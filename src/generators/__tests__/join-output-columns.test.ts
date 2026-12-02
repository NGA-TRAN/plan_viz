import { ExecutionPlanParser } from '../../parsers/execution-plan.parser';
import { BaseNodeGenerator } from '../generators/base-node.generator';
import { NestedLoopJoinNodeGenerator } from '../generators/nested-loop-join-node.generator';
import { PiecewiseMergeJoinNodeGenerator } from '../generators/piecewise-merge-join-node.generator';
import { SortMergeJoinNodeGenerator } from '../generators/sort-merge-join-node.generator';
import { SymmetricHashJoinNodeGenerator } from '../generators/symmetric-hash-join-node.generator';
import { NodeInfo } from '../types/node-info.types';
import { TestHelpers } from './utils/test-helpers';

const scan = (columns: string): string =>
  `DataSourceExec: file_groups={1 group: [[a.parquet]]}, projection=[${columns}]`;

const joins: Array<[string, { prototype: BaseNodeGenerator }]> = [
  ['SortMergeJoinExec: join_type=Inner, on=[(a@0, a@0)]', SortMergeJoinNodeGenerator],
  ['SortMergeJoin: join_type=Inner, on=[(a@0, a@0)]', SortMergeJoinNodeGenerator],
  [
    'SymmetricHashJoinExec: mode=Partitioned, join_type=Inner, on=[(a@0, a@0)]',
    SymmetricHashJoinNodeGenerator,
  ],
  ['NestedLoopJoinExec: join_type=Inner, filter=a@0 > a@1', NestedLoopJoinNodeGenerator],
];

/** Output columns a join reports to its parent, which labels the arrow with them. */
function joinOutputColumns(
  join: string,
  generatorClass: { prototype: BaseNodeGenerator },
  properties: string
): string[] {
  const spy = jest.spyOn(generatorClass.prototype, 'generate');
  const plan = `ProjectionExec: expr=[a@0 as a]\n  ${join}${properties}\n` +
    `    ${scan('a, b')}\n    ${scan('a, c')}`;
  TestHelpers.createGenerator().generate(new ExecutionPlanParser().parse(plan).root);
  const info = spy.mock.results[0].value as NodeInfo;
  spy.mockRestore();
  return info.outputColumns;
}

describe('join output columns', () => {
  it.each(joins)('%s names its output with the embedded projection', (join, generatorClass) => {
    expect(joinOutputColumns(join, generatorClass, ', projection=[c@3, a@0]')).toEqual(['c', 'a']);
  });

  it.each(joins)('%s keeps duplicate projected names', (join, generatorClass) => {
    expect(joinOutputColumns(join, generatorClass, ', projection=[a@0, a@2]')).toEqual(['a', 'a']);
  });

  it.each(joins)('%s lists both inputs\' columns without a projection', (join, generatorClass) => {
    expect(joinOutputColumns(join, generatorClass, '')).toEqual(['a', 'b', 'c']);
  });

  it('PiecewiseMergeJoin, which prints no projection, lists both inputs\' columns', () => {
    const join = 'PiecewiseMergeJoin: operator=Gt, join_type=Inner, on=(a > a)';
    expect(joinOutputColumns(join, PiecewiseMergeJoinNodeGenerator, '')).toEqual(['a', 'b', 'c']);
  });
});
