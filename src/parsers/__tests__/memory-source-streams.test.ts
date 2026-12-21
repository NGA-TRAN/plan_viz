import { ExecutionPlanParser } from '../execution-plan.parser';
import { partitionCounts } from '../../analysis/partition-analysis';
import { ConverterService } from '../../services/converter.service';

const streams = (text: string): number[] => {
  const elements = new ConverterService().convert(text).elements;
  const edges = new Map<string, number>();
  for (const e of elements) {
    if (e.type !== 'arrow') continue;
    const key = `${e.startBinding?.elementId}:${e.endBinding?.elementId}`;
    edges.set(key, (edges.get(key) ?? 0) + 1);
  }
  return [...edges.values()];
};
const count = (properties: string): number | undefined => {
  const root = new ExecutionPlanParser().parse(`DataSourceExec: ${properties}`).root!;
  return partitionCounts(root).get(root)?.value;
};
const labels = (text: string): string => new ConverterService().convert(text).elements
  .filter((e) => e.type === 'text').map((e) => e.text).join('\n');

describe('DataSourceExec partition streams', () => {
  test('omits file metadata only for memory sources, even with batch counts disabled', () => {
    const memory = labels('DataSourceExec: partitions=2, partition_sizes=[2, 1]');
    expect(memory).toContain('partitions: 2\npartition sizes: [2, 1]');
    expect(memory).not.toContain('file groups:');
    expect(labels('DataSourceExec: partitions=0')).not.toContain('file groups:');
    expect(labels('DataSourceExec: file_groups={3 groups: [...]}, partitions=2')).toContain('file groups: 3');
    for (const properties of ['output_partitions=2', 'partitions=bad', 'table=orders']) {
      expect(labels(`DataSourceExec: ${properties}`)).toContain('file groups: unknown');
    }
  });
  test.each(['partitions=2, partition_sizes=[2, 1]', 'partitions=2', 'output_partitions=2'])(
    'preserves %s through Filter and Partial to a new three-way repartition', (properties) => {
      const plan = `CoalescePartitionsExec
  RepartitionExec: partitioning=Hash([key@0], 3), input_partitions=2
    AggregateExec: mode=Partial, gby=[key@0 as key], aggr=[count(*)]
      FilterExec: key@0 >= 20
        DataSourceExec: ${properties}`;
      expect(streams(plan)).toEqual([2, 2, 2, 3]);
      expect(count(properties)).toBe(2);
    });
  test('CollectLeft coalesces the build and preserves the probe count', () => {
    expect(streams(`ProjectionExec: expr=[id@0 as id]
  HashJoinExec: mode=CollectLeft, join_type=Inner, on=[(k@0, id@0)]
    CoalescePartitionsExec
      DataSourceExec: partitions=2, partition_sizes=[2, 1]
    DataSourceExec: partitions=3, partition_sizes=[1, 1, 0]`)).toEqual([2, 1, 3, 3]);
  });
  test('preserves file group and explicit output partitioning contracts', () => {
    expect(count('file_groups={3 groups: [...]}, partitions=2')).toBe(3);
    expect(count('output_partitioning=UnknownPartitioning(4), output_partitions=3, partitions=2')).toBe(4);
    expect(count('output_partitions=3, partitions=2')).toBe(3);
    expect(count('partitions=0')).toBe(0);
    for (const p of ['partition_sizes=[3, 2]', 'partitions=two', 'partitions=-1',
      'partitions=1.5', 'partitions=9007199254740992']) expect(count(p)).toBeUndefined();
  });
  test('uses declared widths, not batch counts, and distinguishes zero from missing', () => {
    const intoFilter = (p: string): number[] => streams(`FilterExec: k@0 > 0\n  DataSourceExec: ${p}`);
    expect(intoFilter('output_partitions=[2]')).toEqual([2]);
    expect(intoFilter('output_partitioning=UnknownPartitioning(4), partitions=2')).toEqual([4]);
    expect(intoFilter('partition_sizes=[2, 1]')).toEqual([1]);
    expect(intoFilter('partitions=0')).toEqual([]);
    expect(intoFilter('partitions=4, partition_sizes=[1, 0, 0, 0]')).toEqual([4]);
  });
  test('large source counts use the existing ellipsis without allocating every position', () => {
    expect(count('partitions=200000')).toBe(200000);
    expect(streams('FilterExec: k@0 > 0\n  DataSourceExec: partitions=200000')).toEqual([4]);
  });
  test('distributed task-local streams are separate from the network bundle', () => {
    const plan = `┌───── DistributedExec
│ [Stage 1] => NetworkCoalesceExec: output_partitions=2, input_tasks=1
└─────
┌───── Stage 1 ── tasks=1, partitions=2
│ FilterExec: key@0 > 0
│   DataSourceExec: partitions=2, partition_sizes=[2, 1]
└─────`;
    expect(streams(plan)).toEqual([2, 1]);
    expect(labels(plan)).not.toContain('file groups:');
    expect(labels(plan)).toContain('partition sizes: [2, 1]');
  });
});
