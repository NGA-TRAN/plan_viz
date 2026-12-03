import { ExecutionPlanParser } from '../../parsers/execution-plan.parser';
import { partitionCounts } from '../partition-analysis';
import { ExecutionPlanNode } from '../../types/execution-plan.types';
import { PartitionCount } from '../../types/plan-document.types';

type Analysis = { root: ExecutionPlanNode; counts: Map<ExecutionPlanNode, PartitionCount> };

const analyze = (text: string): Analysis => {
  const root = new ExecutionPlanParser().parse(text).root!;
  return { root, counts: partitionCounts(root) };
};

// DataFusion 56.0.0 asof_join.slt:461-468.
const partitionedAsOf = `FilterExec: val@1 != a2 AND id@0 != character_length(val@1)
  AsOfJoinExec: on=[(grp = grp)], match=[ts >= ts], projection=[id@0, val@5]
    SortExec: expr=[grp@1 ASC, ts@2 ASC], preserve_partitioning=[true]
      RepartitionExec: partitioning=RoundRobinBatch(4), input_partitions=1
        FilterExec: id@0 > 1
          DataSourceExec: partitions=1, partition_sizes=[1]
    SortExec: expr=[grp@0 ASC, ts@1 ASC], preserve_partitioning=[false]
      DataSourceExec: partitions=1, partition_sizes=[1]`;

const asOfWithLeft = (left: string): string => `AsOfJoinExec: on=[(grp = grp)], match=[ts >= ts]
  ${left}
  SortExec: expr=[grp@0 ASC, ts@1 ASC], preserve_partitioning=[false]
    DataSourceExec: partitions=1, partition_sizes=[1]`;

describe('AsOfJoinExec partition contract', () => {
  test('output partitions follow the left input, not the collected right input', () => {
    const { root, counts } = analyze(partitionedAsOf);
    const join = root.children[0];
    expect(counts.get(join)).toEqual({ value: 4, evidence: 'as-of join left partitions' });
    expect(counts.get(join.children[1])?.value).toBe(1);
    expect(counts.get(root)?.value).toBe(4);
  });

  test('a left input with zero partitions gives zero output partitions', () => {
    const { root, counts } = analyze(asOfWithLeft('FeedSourceExec: output_partitions=0'));
    expect(counts.get(root)).toEqual({ value: 0, evidence: 'as-of join left partitions' });
  });

  test('an unknown left count stays unknown instead of using the right count', () => {
    const { root, counts } = analyze(asOfWithLeft('FeedSourceExec'));
    expect(counts.get(root.children[1])?.value).toBe(1);
    expect(counts.get(root)).toEqual({ value: undefined, evidence: 'as-of join left partitions' });
  });
});
