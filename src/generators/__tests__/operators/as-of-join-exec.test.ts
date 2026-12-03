import { ExcalidrawGenerator } from '../../excalidraw.generator';
import { TestHelpers } from '../utils/test-helpers';
import { NodeBuilder } from '../builders/node.builder';
import { COLORS } from '../../constants';
import { ConverterService } from '../../../services/converter.service';
import { ExecutionPlanNode } from '../../../types/execution-plan.types';
import {
  ExcalidrawArrow,
  ExcalidrawData,
  ExcalidrawElement,
  ExcalidrawText,
} from '../../../types/excalidraw.types';

/** Left input sorted on [grp, ts] with `partitions` streams, as in asof_join.slt:461-468. */
function leftInput(partitions: number, projection = '[id, grp, ts]'): ExecutionPlanNode {
  const source = NodeBuilder.createDataSourceExec({
    file_groups: '1 group: [[l.parquet]]',
    projection,
  });
  const repartition = NodeBuilder.createRepartitionExec(`RoundRobinBatch(${partitions})`, [source], {
    input_partitions: '1',
  });
  return NodeBuilder.createSortExec('[grp@1 ASC, ts@2 ASC]', [repartition], {
    preserve_partitioning: '[true]',
  });
}

/** The single, collected right input. */
function rightInput(sortExpr = '[grp@0 ASC, ts@1 ASC]'): ExecutionPlanNode {
  const source = NodeBuilder.createDataSourceExec({
    file_groups: '1 group: [[r.parquet]]',
    projection: '[grp, ts, val]',
  });
  return NodeBuilder.createSortExec(sortExpr, [source], { preserve_partitioning: '[false]' });
}

function asOfJoin(
  children: ExecutionPlanNode[],
  properties: Record<string, string> = {}
): ExecutionPlanNode {
  return NodeBuilder.createNodeWithChildren('AsOfJoinExec', children, 0, {
    on: '[(grp = grp)]',
    match: '[ts >= ts]',
    ...properties,
  });
}

function withParent(join: ExecutionPlanNode): ExecutionPlanNode {
  return NodeBuilder.createFilterExec('id@0 > 1', [join]);
}

function boxes(scene: ExcalidrawData, title: string): ExcalidrawElement[] {
  return TestHelpers.getTextElements(scene.elements)
    .filter((text) => text.text === title && text.containerId)
    .map((text) => scene.elements.find((element) => element.id === text.containerId)!)
    .sort((a, b) => a.x - b.x);
}

function inside(box: ExcalidrawElement, element: ExcalidrawElement): boolean {
  return element.x >= box.x && element.x + element.width <= box.x + box.width &&
    element.y >= box.y && element.y + element.height <= box.y + box.height;
}

function arrowsBetween(
  scene: ExcalidrawData,
  from: ExcalidrawElement,
  to: ExcalidrawElement
): ExcalidrawArrow[] {
  return scene.elements.filter((element): element is ExcalidrawArrow =>
    element.type === 'arrow' &&
    element.startBinding?.elementId === from.id &&
    element.endBinding?.elementId === to.id);
}

function endX(arrow: ExcalidrawArrow): number {
  return arrow.x + arrow.points[arrow.points.length - 1][0];
}

/** Column labels the parent draws on the join's output arrows. */
function outputLabels(scene: ExcalidrawData, join: ExcalidrawElement): ExcalidrawText[] {
  return TestHelpers.getTextElements(scene.elements)
    .filter((text) => !text.containerId && text.groupIds.includes(join.groupIds[0]) &&
      text.y + text.height <= join.y)
    .sort((a, b) => a.x - b.x);
}

function labelText(labels: ExcalidrawText[]): string {
  return labels.map((label) => label.text).join('');
}

function orderedColumns(labels: ExcalidrawText[]): string[] {
  return labels
    .filter((label) => label.strokeColor === COLORS.ORDERED_COLUMN)
    .flatMap((label) => label.text.split(',').map((column) => column.trim()))
    .filter((column) => column.length > 0);
}

describe('ExcalidrawGenerator - AsOfJoinExec', () => {
  let generator: ExcalidrawGenerator;

  beforeEach(() => {
    generator = TestHelpers.createGenerator();
  });

  it('renders a two-input join with on= and match= details instead of the neutral box', () => {
    const scene = generator.generate(
      asOfJoin([leftInput(4), rightInput()], { projection: '[id@0, val@5]' })
    );
    const [join] = boxes(scene, 'AsOfJoinExec');
    const [left, right] = boxes(scene, 'SortExec');

    const texts = TestHelpers.getTextElements(scene.elements)
      .filter((text) => inside(join, text))
      .map((text) => text.text);
    expect(texts).toEqual(['AsOfJoinExec', 'on=[(grp = grp)]\nmatch=[ts >= ts]']);
    expect(TestHelpers.getEllipses(scene.elements).filter((e) => inside(join, e))).toHaveLength(0);
    expect(left.y).toBe(right.y);
    expect(left.x + left.width).toBeLessThan(join.x);
    expect(right.x).toBeGreaterThan(join.x + join.width);
  });

  it('keeps on=[] for a join without equality keys', () => {
    const scene = new ConverterService().convert(`AsOfJoinExec: on=[], match=[ts >= ts], projection=[id@0]
  SortExec: expr=[ts@1 ASC], preserve_partitioning=[false]
    DataSourceExec: partitions=1, partition_sizes=[1]
  SortExec: expr=[ts@0 ASC], preserve_partitioning=[false]
    DataSourceExec: partitions=1, partition_sizes=[1]`);
    const [join] = boxes(scene, 'AsOfJoinExec');
    const details = TestHelpers.getTextElements(scene.elements)
      .filter((text) => inside(join, text) && text.text !== 'AsOfJoinExec');
    expect(details.map((text) => text.text)).toEqual(['on=[]\nmatch=[ts >= ts]']);
  });

  it('emits one output stream per left partition, not per right partition', () => {
    const scene = generator.generate(
      withParent(asOfJoin([leftInput(4), rightInput()], { projection: '[id@0, val@5]' }))
    );
    const [join] = boxes(scene, 'AsOfJoinExec');
    const [left, right] = boxes(scene, 'SortExec');
    const [parent] = boxes(scene, 'FilterExec');

    const leftArrows = arrowsBetween(scene, left, join);
    const rightArrows = arrowsBetween(scene, right, join);
    expect(leftArrows).toHaveLength(4);
    expect(rightArrows).toHaveLength(1);
    expect(arrowsBetween(scene, join, parent)).toHaveLength(4);
    expect(Math.max(...leftArrows.map(endX))).toBeLessThan(Math.min(...rightArrows.map(endX)));
  });

  it('follows the left count even when a malformed right input has several partitions', () => {
    const right = NodeBuilder.createRepartitionExec('RoundRobinBatch(3)', [rightInput()], {
      input_partitions: '1',
    });
    const scene = generator.generate(withParent(asOfJoin([leftInput(2), right])));
    const [join] = boxes(scene, 'AsOfJoinExec');
    const [repartition] = boxes(scene, 'RepartitionExec').slice(-1);
    const [parent] = boxes(scene, 'FilterExec');

    expect(arrowsBetween(scene, repartition, join)).toHaveLength(3);
    expect(arrowsBetween(scene, join, parent)).toHaveLength(2);
  });

  it('labels output columns from projection= without column indices', () => {
    const scene = generator.generate(
      withParent(asOfJoin([leftInput(4), rightInput()], { projection: '[id@0, val@5]' }))
    );
    const [join] = boxes(scene, 'AsOfJoinExec');

    expect(labelText(outputLabels(scene, join))).toBe('id, val');
  });

  it('outputs left columns, then right columns, and the left order without projection=', () => {
    const scene = generator.generate(withParent(asOfJoin([leftInput(4), rightInput()])));
    const labels = outputLabels(scene, boxes(scene, 'AsOfJoinExec')[0]);

    expect(labelText(labels)).toBe('id, grp, ts, val');
    expect(orderedColumns(labels)).toEqual(['grp', 'ts']);
  });

  it('keeps the left sort prefix that survives projection=', () => {
    const scene = generator.generate(
      withParent(asOfJoin([leftInput(4), rightInput()], { projection: '[grp@1, ts@2, val@5]' }))
    );
    const labels = outputLabels(scene, boxes(scene, 'AsOfJoinExec')[0]);

    expect(labelText(labels)).toBe('grp, ts, val');
    expect(orderedColumns(labels)).toEqual(['grp', 'ts']);
  });

  it('clears the order when projection= drops the leading sort column', () => {
    const scene = generator.generate(
      withParent(asOfJoin([leftInput(4), rightInput()], { projection: '[id@0, ts@2, val@5]' }))
    );
    const labels = outputLabels(scene, boxes(scene, 'AsOfJoinExec')[0]);

    expect(labelText(labels)).toBe('id, ts, val');
    expect(orderedColumns(labels)).toEqual([]);
  });

  it('never takes order from the right input, even through same-named columns', () => {
    const rightColumns = generator.generate(
      withParent(asOfJoin([leftInput(4), rightInput()], { projection: '[grp@3, ts@4, val@5]' }))
    );
    const rightSorted = generator.generate(
      withParent(asOfJoin([leftInput(4), rightInput('[val@2 ASC]')], {
        projection: '[id@0, val@5]',
      }))
    );

    const labels = [rightColumns, rightSorted].map((scene) =>
      outputLabels(scene, boxes(scene, 'AsOfJoinExec')[0]));
    expect(labels.map(labelText)).toEqual(['grp, ts, val', 'id, val']);
    expect(labels.map(orderedColumns)).toEqual([[], []]);
  });

  it('does not invent order when the left columns are unknown', () => {
    const left = NodeBuilder.createSortExec('[grp@1 ASC, ts@2 ASC]', [
      NodeBuilder.createDataSourceExec({ partitions: '1', partition_sizes: '[1]' }),
    ], { preserve_partitioning: '[false]' });
    const scene = generator.generate(
      withParent(asOfJoin([left, rightInput()], { projection: '[grp@1, ts@2, val@5]' }))
    );
    const labels = outputLabels(scene, boxes(scene, 'AsOfJoinExec')[0]);

    expect(labelText(labels)).toBe('grp, ts, val');
    expect(orderedColumns(labels)).toEqual([]);
  });

  it('emits no output streams when the left input has zero partitions', () => {
    const left = NodeBuilder.createNodeWithChildren('FeedSourceExec', [], 0, {
      output_partitions: '0',
    });
    const scene = generator.generate(withParent(asOfJoin([left, rightInput()])));
    const [join] = boxes(scene, 'AsOfJoinExec');
    const [feed] = boxes(scene, 'FeedSourceExec');
    const [right] = boxes(scene, 'SortExec');
    const [parent] = boxes(scene, 'FilterExec');

    expect(arrowsBetween(scene, feed, join)).toHaveLength(0);
    expect(arrowsBetween(scene, right, join)).toHaveLength(1);
    expect(arrowsBetween(scene, join, parent)).toHaveLength(0);
  });

  it('elides inner left partitions with an omission marker for many partitions', () => {
    const scene = generator.generate(withParent(asOfJoin([leftInput(16), rightInput()])));
    const [join] = boxes(scene, 'AsOfJoinExec');
    const [left] = boxes(scene, 'SortExec');
    const [parent] = boxes(scene, 'FilterExec');

    const leftArrows = arrowsBetween(scene, left, join);
    expect(leftArrows.map((arrow) => arrow.customData?.partitionIndex)).toEqual([0, 1, 14, 15]);
    const markers = scene.elements.filter(
      (element) => element.customData?.role === 'partition-input-ellipsis' &&
        element.customData.total === 16
    );
    expect(markers.map((marker) => marker.customData?.omitted)).toContain(12);
    expect(arrowsBetween(scene, join, parent)).toHaveLength(4);
  });

  it('throws when the child count is not 2', () => {
    expect(() => generator.generate(asOfJoin([leftInput(1)]))).toThrow(
      'AsOfJoinExec must have exactly 2 children, but found 1'
    );
  });
});
