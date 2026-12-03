import * as fs from 'fs';
import * as path from 'path';
import { ExecutionPlanParser } from '../execution-plan.parser';
import { PlanDocumentParser } from '../plan-document.parser';
import { partitionCounts } from '../../analysis/partition-analysis';
import { analyzeDistributed } from '../../analysis/distributed-analysis';
import { ConverterService } from '../../services/converter.service';

const counts = (text: string, capacity?: number): Array<number | undefined> => {
  const root = new ExecutionPlanParser().parse(text).root!;
  return [...partitionCounts(root, capacity).values()].map((count) => count.value);
};

describe('partition counts inferred from consumers', () => {
  test('bracketed output metadata overrides child fallback without changing the child count', () => {
    expect(counts('ArchiveSinkExec: partitions=[1]\n' +
      '  RepartitionExec: partitioning=RoundRobinBatch(3)\n    EmptyExec')).toEqual([1, 3, 1]);
    expect(counts('FeedSourceExec: output_partitions=[0]')).toEqual([0]);
  });
  test.each(['[]', '[1, 2]', '[unknown]', '[-1]', '[1.5]', '[9007199254740992]', '[[1]]', '[1'])(
    'does not invent a count from invalid bracketed metadata %s', (value) => {
      expect(counts('FeedSourceExec: partitions=' + value)).toEqual([undefined]);
    });
  test('a gather respects bracketed sink output metadata with whitespace-delimited properties', () => {
    const text = '┌───── DistributedExec\n│ [Stage 1] => NetworkCoalesceExec: output_partitions=1, input_tasks=1\n└─────\n' +
      '┌───── Stage 1 ── tasks=1, partitions=1\n' +
      '│ ArchiveSinkExec: object_store_url=[s3://example/] sink_folder=[sample/] partitions=[1]\n' +
      '│   RepartitionExec: partitioning=RoundRobinBatch(3)\n│     EmptyExec\n└─────';
    const document = new PlanDocumentParser().parse(text);
    if (document.kind === 'single') throw new Error('Expected distributed plan');
    const result = analyzeDistributed(document);
    const producer = result.tasks.find((task) => task.stage === '1')!;
    expect(producer.counts.get(producer.root)?.value).toBe(1);
    expect(producer.counts.get(producer.root.children[0])?.value).toBe(3);
    expect(result.connections[0].pairs).toEqual([{ from: 0, to: 0, streams: 1 }]);
    expect(result.diagnostics).toEqual([]);
    expect(new ConverterService().convert(text).elements.length).toBeGreaterThan(0);
    const conflict = new PlanDocumentParser().parse(text.replace('partitions=[1]', 'partitions=[2]'));
    if (conflict.kind === 'single') throw new Error('Expected distributed plan');
    expect(() => analyzeDistributed(conflict)).toThrow('Gather partition conflict');
  });
  test('repartition input metadata crosses cooperative and preserving wrappers', () => {
    expect(counts('RepartitionExec: partitioning=RoundRobinBatch(8), input_partitions=1\n' +
      '  CooperativeExec\n    FilterExec: predicate=value@0 > 0\n      SequenceSourceExec: t0:[0-6), t1:[6-11)'))
      .toEqual([1, 1, 1, 8]);
  });
  test('structurally recognized repartition works without a registered name', () => {
    expect(counts('RedistributeExec: partitioning=RoundRobinBatch(8), input_partitions=2\n  FeedSourceExec'))
      .toEqual([2, 8]);
  });
  test('range repartitioning counts effective partitions, not the retained sample capacity', () => {
    const scan = 'StreamingTableExec: partition_sizes=3, ' +
      'output_partitioning=Range([k@0 ASC], [(20), (40)], 3, max 6)';
    const range = 'RepartitionExec: ' +
      'partitioning=Range([k@0 ASC], [(20), (30), (40), (50)], 5, max 6), input_partitions=3';
    const join = 'HashJoinExec: mode=Partitioned, join_type=Inner, on=[(k@0, k@0)]';
    expect(counts(`${join}\n  ${range}\n    ${scan}\n  ${range}\n    ${scan}`))
      .toEqual([3, 5, 3, 5, 5]);
    expect(counts(
      'RedistributeExec: partitioning=Range([k@0 ASC], [(1), (2), (3)], 4), input_partitions=3\n' +
      '  FeedSourceExec'
    )).toEqual([3, 4]);
  });
  test('range output metadata with a sample capacity establishes a source count', () => {
    expect(counts('FeedSourceExec: output_partitioning=Range([k@0 ASC], [(2), (4)], 3, max 6)'))
      .toEqual([3]);
  });
  test.each([
    'Range([k@0 ASC], [(10)], two)', 'Range([k@0 ASC], [(10)], 2, max)', 'Range([k@0 ASC], 2)',
    'Range([k@0 ASC], [(10)], 2, 6)', 'Range([k@0 ASC], [(10)], 9007199254740993)',
  ])('does not count malformed range partitioning %s', (partitioning) => {
    expect(counts(`RepartitionExec: partitioning=${partitioning}\n  FeedSourceExec`))
      .toEqual([undefined, undefined]);
  });
  test('preserving sort and partial aggregates transmit known output capacity', () => {
    expect(counts('SortExec: preserve_partitioning=[true]\n' +
      '  AggregateExec: mode=Partial, gby=[key@0 as key], aggr=[count(*)]\n    FeedSourceExec', 2))
      .toEqual([2, 2, 2]);
  });
  test('custom unary fallback carries consumer counts through unknown wrappers', () => {
    expect(counts('MysteryExec\n  AnotherMysteryExec\n    FeedSourceExec', 4)).toEqual([4, 4, 4]);
  });
  test.each(['CoalescePartitionsExec', 'SortExec: preserve_partitioning=[false]',
    'SortExec', 'AggregateExec: mode=Final, gby=[], aggr=[count(*)]'])('does not infer input counts through %s', (operator) => {
    expect(counts(operator + '\n  FeedSourceExec', 1)[0]).toBeUndefined();
  });
  test('source metadata and local contracts take precedence over contradictory consumer hints', () => {
    expect(counts('RepartitionExec: partitioning=RoundRobinBatch(8), input_partitions=1\n' +
      '  CooperativeExec\n    DataSourceExec: file_groups={4 groups: [...]}')).toEqual([4, 4, 8]);
    expect(counts('FeedSourceExec: output_partitions=3', 2)).toEqual([3]);
    expect(counts('CoalescePartitionsExec\n  FeedSourceExec', 2)).toEqual([undefined, 1]);
  });
  test('elided file_groups form establishes source partition counts only when braced', () => {
    expect(counts('DataSourceExec: file_groups={3 groups}')).toEqual([3]);
    expect(counts('DataSourceExec: file_groups={1 group}')).toEqual([1]);
    expect(counts('DataSourceExec: file_groups={groups}')).toEqual([undefined]);
    expect(counts('DataSourceExec: file_groups=3 groups')).toEqual([undefined]);
  });
  test.each(['unknown', '-1', '1.5', '9007199254740992'])('rejects invalid input count %s', (value) => {
    expect(counts('RepartitionExec: partitioning=RoundRobinBatch(8), input_partitions=' + value + '\n  FeedSourceExec'))
      .toEqual([undefined, 8]);
  });
  test('task ranges and chunk lists alone do not establish a custom source contract', () => {
    expect(counts('SequenceSourceExec: t0:[0-6), t1:[6-11)')).toEqual([undefined]);
    expect(counts('FeedSourceExec: tasks=2, partition_chunks=[[3, 1], [2], [4], [1, 1]]')).toEqual([undefined]);
  });
  test.each([
    ['custom_source_repartition', 1, 16],
    ['work_feed_gather', 2, 2],
  ])('%s resolves custom sources and draws exact stream bundles', (name, sourcePartitions, streams) => {
    const text = fs.readFileSync(path.join(__dirname, '../../../tests/distributed/' + name + '.sql'), 'utf8');
    const document = new PlanDocumentParser().parse(text);
    if (document.kind === 'single') throw new Error('Expected distributed plan');
    const result = analyzeDistributed(document);
    expect(result.diagnostics).toEqual([]);
    const tasks = result.tasks.filter((task) => task.stage === '1');
    for (const task of tasks) {
      const leaf = [...task.counts.keys()].find((node) => node.children.length === 0)!;
      expect(task.counts.get(leaf)?.value).toBe(sourcePartitions);
    }
    expect(result.connections.find((edge) => edge.producer === '1')?.pairs)
      .toEqual([{ from: 0, to: 0, streams }, { from: 1, to: 0, streams }]);
    const scene = new ConverterService().convert(text);
    expect(scene.elements.filter((element) => element.type === 'text')
      .some((element) => element.text.includes('unknown') || element.text.startsWith('Diagnostics'))).toBe(false);
  });
});

describe('DML result leaves', () => {
  // DataFusion 56.0.0 delete.slt:26, :65 and update.slt:25, a datafusion-cli 56.0.0 update
  // with a predicate, and DataFusion 55.3.0 delete.slt:39.
  test.each([
    'MemDeleteExec',
    'MemDeleteExec: predicate=[CAST(a@0 AS Int64) = 1, 1 = 1, true]',
    'MemUpdateExec: set=[a=CAST(1 AS Int32), b=CAST(2 AS Utf8View), c=3, d=CAST(NULL AS Int32)]',
    'MemUpdateExec: set=[b=z], predicate=[a@0 > 1]',
    'DmlResultExec: rows_affected=0',
  ])('%s declares one partition over a contradictory consumer hint', (line) => {
    expect(counts('CooperativeExec\n  ' + line, 4)).toEqual([1, 1]);
  });
});
