import { ExcalidrawGenerator } from '../../excalidraw.generator';
import { TestHelpers } from '../utils/test-helpers';
import { NodeBuilder } from '../builders/node.builder';
import { COLORS } from '../../constants';
import { ExecutionPlanNode } from '../../../types/execution-plan.types';
import { ExecutionPlanParser } from '../../../parsers/execution-plan.parser';
import {
  PiecewiseMergeJoinNodeGenerator,
} from '../../generators/piecewise-merge-join-node.generator';
import { NodeInfo } from '../../types/node-info.types';

type ScanPair = [ExecutionPlanNode, ExecutionPlanNode];

/** Renders a plan and returns what the piecewise merge join reported to its parent. */
function renderJoin(root: ExecutionPlanNode): { info: NodeInfo; texts: string[] } {
  const spy = jest.spyOn(PiecewiseMergeJoinNodeGenerator.prototype, 'generate');
  try {
    const result = TestHelpers.createGenerator().generate(root);
    expect(spy).toHaveBeenCalledTimes(1);
    return {
      info: spy.mock.results[0].value,
      texts: TestHelpers.getTextElements(result.elements).map((t) => t.text),
    };
  } finally {
    spy.mockRestore();
  }
}

describe('ExcalidrawGenerator - PiecewiseMergeJoinExec', () => {
  let generator: ExcalidrawGenerator;

  beforeEach(() => {
    generator = TestHelpers.createGenerator();
  });

  function sortedSides(): ScanPair {
    return [
      {
        ...NodeBuilder.createSortExec('[ts@0 ASC]', [
          NodeBuilder.createDataSourceExec({
            file_groups: '2 groups: [[l1.parquet], [l2.parquet]]',
            projection: '[ts, val]',
          }),
        ]),
        level: 1,
      },
      {
        ...NodeBuilder.createSortExec('[ts@0 ASC]', [
          NodeBuilder.createDataSourceExec({
            file_groups: '2 groups: [[r1.parquet], [r2.parquet]]',
            projection: '[ts, val]',
          }),
        ]),
        level: 1,
      },
    ];
  }

  it('should render PiecewiseMergeJoinExec with join_type, on, and op', () => {
    const node = NodeBuilder.createNodeWithChildren('PiecewiseMergeJoinExec', sortedSides(), 0, {
      join_type: 'Inner',
      on: '[(ts@0, ts@0)]',
      op: 'GtEq',
    });

    const result = generator.generate(node);
    const texts = TestHelpers.getTextElements(result.elements).map((t) => t.text);

    TestHelpers.assertHasOperator(result, 'PiecewiseMergeJoinExec');
    expect(texts.some((text) => text.includes('join_type=Inner'))).toBe(true);
    expect(texts.some((text) => text.includes('on='))).toBe(true);
    expect(texts.some((text) => text.includes('op=GtEq'))).toBe(true);
    expect(texts).not.toContain('unimplemented');
    expect(texts).not.toContain('HashTable');
    const orangeEllipses = TestHelpers.getEllipses(result.elements).filter(
      (el) => el.strokeColor === COLORS.ORANGE_BORDER
    );
    expect(orangeEllipses).toHaveLength(0);
  });

  it('should throw when child count is not 2', () => {
    expect(() =>
      generator.generate(NodeBuilder.createNodeWithChildren('PiecewiseMergeJoinExec', [], 0))
    ).toThrow(/exactly 2 children/);
  });

  it('should color the join key blue when both children are sorted on it', () => {
    const join = NodeBuilder.createNodeWithChildren('PiecewiseMergeJoinExec', sortedSides(), 0, {
      join_type: 'Inner',
      on: '[(ts@0, ts@0)]',
      op: 'GtEq',
    });
    const node = NodeBuilder.createProjectionExec('[ts, val]', [join]);

    const result = generator.generate(node);
    const labels = TestHelpers.getTextElements(result.elements);
    const blueTs = labels.filter(
      (t) => t.strokeColor === COLORS.ORDERED_COLUMN && t.text.includes('ts')
    );
    expect(blueTs.length).toBeGreaterThan(0);
    const leftPair = labels.find((t) => t.text === 'ts' && t.strokeColor === COLORS.ORDERED_COLUMN);
    const valNextToTs = labels.find(
      (t) => t.text === ', val' && leftPair && Math.abs(t.y - leftPair.y) < 1
    );
    expect(valNextToTs).toBeDefined();
    if (leftPair && valNextToTs) {
      expect(leftPair.x + leftPair.width).toBeLessThanOrEqual(valNextToTs.x + 0.01);
    }
  });

  it('should not claim the join key order for an inner join', () => {
    const join = NodeBuilder.createNodeWithChildren('PiecewiseMergeJoinExec', sortedSides(), 0, {
      join_type: 'Inner',
      on: '[(ts@0, ts@0)]',
      op: 'GtEq',
    });

    expect(renderJoin(join).info.outputSortOrder).toEqual([]);
  });

  it('should emit one output arrow per streamed partition', () => {
    const join = NodeBuilder.createNodeWithChildren('PiecewiseMergeJoinExec', sortedSides(), 0, {
      join_type: 'Inner',
      on: '[(ts@0, ts@0)]',
      op: 'GtEq',
    });
    const node = NodeBuilder.createProjectionExec('[ts, val]', [join]);

    const result = generator.generate(node);
    // 2+2 file-group, 2+2 into Sort, 2+2 into join, 2 into Projection.
    TestHelpers.assertHasArrows(result, 14);
  });
});

describe('ExcalidrawGenerator - printed PiecewiseMergeJoin', () => {
  // DataFusion prints `PiecewiseMergeJoin:` while `name()` returns PiecewiseMergeJoinExec.
  // The first child is buffered into one partition; the second is streamed.
  function render(join: string, streamedOrdering = ''): { info: NodeInfo; texts: string[] } {
    const plan = `${join}\n` +
      '  SortExec: expr=[l@0 ASC], preserve_partitioning=[false]\n' +
      '    DataSourceExec: file_groups={1 group: [[l.parquet]]}, projection=[l]\n' +
      '  DataSourceExec: file_groups={3 groups: [[r0.parquet], [r1.parquet], [r2.parquet]]}, ' +
      `projection=[id, r]${streamedOrdering}`;
    return renderJoin(new ExecutionPlanParser().parse(plan).root!);
  }

  it('should render the printed name, operator, join_type, and range predicate', () => {
    const { texts } = render('PiecewiseMergeJoin: operator=Gt, join_type=Inner, on=(l > r)');

    expect(texts).toContain('PiecewiseMergeJoin');
    expect(texts).not.toContain('PiecewiseMergeJoinExec');
    expect(texts.some((text) => text.includes('operator=Gt'))).toBe(true);
    expect(texts.some((text) => text.includes('join_type=Inner'))).toBe(true);
    expect(texts.some((text) => text.includes('on=(l > r)'))).toBe(true);
  });

  it.each([
    'PiecewiseMergeJoin: operator=Gt, join_type=Inner, on=(l > r)',
    'PiecewiseMergeJoin: operator=LtEq, join_type=Left, on=(l <= r)',
    'PiecewiseMergeJoin: operator=Gt, join_type=RightSemi, on=(l > r)',
    'PiecewiseMergeJoinExec: join_type=Inner, on=[(l@0, r@1)], op=GtEq',
  ])('%s outputs the streamed child\'s partitions', (join) => {
    expect(render(join).info.inputArrowCount).toBe(3);
  });

  it.each(['RightSemi', 'RightAnti', 'RightMark'])(
    '%s keeps the streamed child\'s order',
    (joinType) => {
      const join = `PiecewiseMergeJoin: operator=Gt, join_type=${joinType}, on=(l > r)`;
      expect(render(join, ', output_ordering=[id@0 ASC]').info.outputSortOrder).toEqual(['id']);
    }
  );

  it.each(['Inner', 'Left', 'Right', 'Full', 'LeftSemi', 'LeftAnti', 'LeftMark'])(
    '%s declares no output order',
    (joinType) => {
      const join = `PiecewiseMergeJoin: operator=Gt, join_type=${joinType}, on=(l > r)`;
      expect(render(join, ', output_ordering=[id@0 ASC]').info.outputSortOrder).toEqual([]);
    }
  );
});
