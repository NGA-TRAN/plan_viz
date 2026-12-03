import { ExecutionPlanParser } from '../../parsers/execution-plan.parser';
import { ExecutionPlanNode } from '../../types/execution-plan.types';
import { partitionCounts } from '../partition-analysis';

type Row = [operator: string, value: number | undefined, evidence: string];

/** Partition count and evidence of every node, in printed (pre-order) order. */
const analyze = (text: string): Row[] => {
  const root = new ExecutionPlanParser().parse(text).root!;
  const counts = partitionCounts(root);
  const rows: Row[] = [];
  const visit = (node: ExecutionPlanNode): void => {
    const count = counts.get(node)!;
    rows.push([node.operator, count.value, count.evidence]);
    node.children.forEach(visit);
  };
  visit(root);
  return rows;
};

const fourBodyPartitions =
  '  RepartitionExec: partitioning=RoundRobinBatch(4), input_partitions=1\n' +
  '    EmptyExec\n';
const continuation = 'materialized CTE continuation partitions';
const scanNotPrinted = 'materialized CTE scan partitions not printed';

describe('materialized CTE partition contracts', () => {
  test('the producer outputs the continuation count, never the body count', () => {
    expect(analyze('MaterializedCteExec: name=c\n' + fourBodyPartitions +
      '  RepartitionExec: partitioning=RoundRobinBatch(2), input_partitions=1\n' +
      '    MaterializedCteScanExec: name=c')[0]).toEqual(['MaterializedCteExec', 2, continuation]);
  });

  test('a zero-partition continuation is a known count', () => {
    expect(analyze('MaterializedCteExec: name=c\n' + fourBodyPartitions +
      '  FeedSourceExec: output_partitions=0')[0])
      .toEqual(['MaterializedCteExec', 0, continuation]);
  });

  test('an unknown continuation leaves the producer unknown although the body is known', () => {
    expect(analyze('MaterializedCteExec: name=c\n' + fourBodyPartitions +
      '  UnionExec\n    MaterializedCteScanExec: name=c\n    MaterializedCteScanExec: name=c')[0])
      .toEqual(['MaterializedCteExec', undefined, continuation]);
  });

  test('a producer without both children has no count', () => {
    expect(analyze('MaterializedCteExec: name=c\n' + fourBodyPartitions)[0])
      .toEqual(['MaterializedCteExec', undefined, 'unknown operator contract']);
  });

  test('scans keep an explicit unknown count and never take the body count', () => {
    const rows = analyze('MaterializedCteExec: name=c\n' + fourBodyPartitions +
      '  UnionExec\n' +
      '    MaterializedCteScanExec: name=c\n' +
      '    FilterExec: v@1 > 3\n' +
      '      MaterializedCteScanExec: name=c');
    expect(rows.filter(([operator]) => operator === 'MaterializedCteScanExec')).toEqual([
      ['MaterializedCteScanExec', undefined, scanNotPrinted],
      ['MaterializedCteScanExec', undefined, scanNotPrinted],
    ]);
  });

  test('consumer input metadata still establishes a scan count', () => {
    expect(analyze('RepartitionExec: partitioning=Hash([g@0], 4), input_partitions=4\n' +
      '  ProjectionExec: expr=[g@0 as g]\n' +
      '    MaterializedCteScanExec: name=c')[2])
      .toEqual(['MaterializedCteScanExec', 4, 'consumer input partition contract']);
  });
});
