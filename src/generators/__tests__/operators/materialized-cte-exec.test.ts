import { ExecutionPlanParser } from '../../../parsers/execution-plan.parser';
import {
  ExcalidrawArrow, ExcalidrawData, ExcalidrawElement, ExcalidrawText,
} from '../../../types/excalidraw.types';
import { arrowEndpoint } from '../../utils/arrow-binding';
import { ExcalidrawGenerator } from '../../excalidraw.generator';
import { TestHelpers } from '../utils/test-helpers';

describe('ExcalidrawGenerator - MaterializedCteExec', () => {
  let generator: ExcalidrawGenerator;

  beforeEach(() => {
    generator = TestHelpers.createGenerator();
  });

  // Body: 4 streams of [k, v] ordered by v. Continuation: 2 streams of [k] ordered by k.
  const producerPlan = 'CoalescePartitionsExec\n' +
    '  MaterializedCteExec: name=c, metrics=[spill_count=0, buffered_rows=4]\n' +
    '    SortExec: expr=[v@1 ASC], preserve_partitioning=[true]\n' +
    '      RepartitionExec: partitioning=RoundRobinBatch(4), input_partitions=1\n' +
    '        ProjectionExec: expr=[k@0 as k, v@1 as v]\n' +
    '          EmptyExec\n' +
    '    DataSourceExec: file_groups={2 groups: [[a.parquet], [b.parquet]]}, projection=[k], ' +
    'output_ordering=[k@0 ASC], file_type=parquet';

  function render(text: string): ExcalidrawData {
    return generator.generate(new ExecutionPlanParser().parse(text).root);
  }

  function operatorBox(scene: ExcalidrawData, operator: string): ExcalidrawElement {
    const title = TestHelpers.findElementByText(scene.elements, operator);
    const rectangle = scene.elements.find((element) => element.id === title?.containerId);
    if (!rectangle || rectangle.type !== 'rectangle') throw new Error('Missing box: ' + operator);
    return rectangle;
  }

  function arrowsInto(scene: ExcalidrawData, target: ExcalidrawElement): ExcalidrawArrow[] {
    return scene.elements.filter((element): element is ExcalidrawArrow =>
      element.type === 'arrow' && element.endBinding?.elementId === target.id
    );
  }

  function bufferGlyph(scene: ExcalidrawData): ExcalidrawElement {
    const box = operatorBox(scene, 'MaterializedCteExec');
    const ellipses = TestHelpers.getEllipses(scene.elements).filter((ellipse) =>
      ellipse.x >= box.x && ellipse.x + ellipse.width <= box.x + box.width &&
      ellipse.y >= box.y && ellipse.y + ellipse.height <= box.y + box.height
    );
    expect(ellipses).toHaveLength(1);
    return ellipses[0];
  }

  function centerX(element: ExcalidrawElement): number {
    return element.x + element.width / 2;
  }

  function arrowXAt(arrow: ExcalidrawArrow, y: number): number {
    const start = arrowEndpoint(arrow, 'start');
    const end = arrowEndpoint(arrow, 'end');
    return start.x + (end.x - start.x) * (y - start.y) / (end.y - start.y);
  }

  it('renders its name and a buffer glyph instead of the neutral property list', () => {
    const scene = render(producerPlan);
    const box = operatorBox(scene, 'MaterializedCteExec');
    const texts = TestHelpers.getTextElements(scene.elements);
    expect(texts.map((text) => text.text)).toContain('name=c');
    expect(texts.some((text) => text.text.includes('metrics='))).toBe(false);

    const buffer = bufferGlyph(scene);
    expect(buffer.strokeColor).toBe(box.strokeColor);
    const label = texts.find((text) => text.text === 'buffer');
    expect(label).toBeDefined();
    expect(label!.x).toBeGreaterThanOrEqual(buffer.x);
    expect(label!.x + label!.width).toBeLessThanOrEqual(buffer.x + buffer.width);
  });

  it('places the body on the left and the continuation on the right', () => {
    const scene = render(producerPlan);
    const producer = operatorBox(scene, 'MaterializedCteExec');
    expect(centerX(operatorBox(scene, 'SortExec'))).toBeLessThan(producer.x);
    expect(centerX(operatorBox(scene, 'DataSourceExec')))
      .toBeGreaterThan(producer.x + producer.width);
  });

  it('keeps each side column label beside its arrows after adaptive layout', () => {
    // Scan titles overflow the default width, which switches on the adaptive layout.
    const scene = render(
      'MaterializedCteExec: name=c\n' +
      '  ProjectionExec: expr=[k@0 as k, v@1 as v2]\n' +
      '    EmptyExec\n' +
      '  UnionExec\n' +
      '    FilterExec: v2@1 > 30, projection=[k@0]\n' +
      '      MaterializedCteScanExec: name=c\n' +
      '    FilterExec: v2@1 < 30, projection=[k@0]\n' +
      '      MaterializedCteScanExec: name=c'
    );
    const producer = operatorBox(scene, 'MaterializedCteExec');
    const childTop = operatorBox(scene, 'UnionExec').y;
    const label = (text: string): ExcalidrawText => {
      const found = TestHelpers.getTextElements(scene.elements).find((candidate) =>
        candidate.text === text && !candidate.containerId &&
        candidate.y > producer.y + producer.height && candidate.y < childTop
      );
      if (!found) throw new Error('Missing column label: ' + text);
      return found;
    };

    const body = label('k, v2');
    for (const arrow of arrowsInto(scene, bufferGlyph(scene))) {
      expect(body.x + body.width).toBeLessThanOrEqual(arrowXAt(arrow, body.y + body.height / 2));
    }
    const continuation = label('k');
    for (const arrow of arrowsInto(scene, producer)) {
      expect(continuation.x).toBeGreaterThanOrEqual(
        arrowXAt(arrow, continuation.y + continuation.height / 2)
      );
    }
  });

  it('fills the buffer from the body and outputs the continuation streams', () => {
    const scene = render(producerPlan);
    const producer = operatorBox(scene, 'MaterializedCteExec');
    const body = operatorBox(scene, 'SortExec');
    const continuation = operatorBox(scene, 'DataSourceExec');

    const intoBuffer = arrowsInto(scene, bufferGlyph(scene));
    expect(intoBuffer).toHaveLength(4);
    expect(intoBuffer.every((arrow) => arrow.startBinding?.elementId === body.id)).toBe(true);

    const intoBox = arrowsInto(scene, producer);
    expect(intoBox).toHaveLength(2);
    expect(intoBox.every((arrow) => arrow.startBinding?.elementId === continuation.id)).toBe(true);

    const output = arrowsInto(scene, operatorBox(scene, 'CoalescePartitionsExec'));
    expect(output).toHaveLength(2);
    expect(output.every((arrow) => arrow.startBinding?.elementId === producer.id)).toBe(true);
  });

  it('elides inner body partitions with an omission marker for many partitions', () => {
    const scene = render(producerPlan.replace('RoundRobinBatch(4)', 'RoundRobinBatch(16)'));

    const intoBuffer = arrowsInto(scene, bufferGlyph(scene));
    expect(intoBuffer.map((arrow) => arrow.customData?.partitionIndex)).toEqual([0, 1, 14, 15]);
    const markers = scene.elements.filter((element) =>
      element.customData?.role === 'partition-input-ellipsis' && element.customData.total === 16
    );
    expect(markers.map((marker) => marker.customData?.omitted)).toContain(12);
    expect(arrowsInto(scene, operatorBox(scene, 'MaterializedCteExec'))).toHaveLength(2);
  });

  it('keeps the columns and order of the continuation, not of the body', () => {
    const scene = render(producerPlan);
    const parent = operatorBox(scene, 'CoalescePartitionsExec');
    const band = arrowsInto(scene, parent).map((arrow) => arrowEndpoint(arrow, 'start').y);
    const labels = TestHelpers.getTextElements(scene.elements).filter((text: ExcalidrawText) =>
      !text.containerId && text.y > parent.y + parent.height &&
      text.y + text.height < Math.min(...band)
    );
    expect(labels.map((text) => [text.text, text.strokeColor])).toEqual([['k', '#1e90ff']]);
  });

  it('throws unless it has exactly two children', () => {
    expect(() => render('MaterializedCteExec: name=c\n  EmptyExec')).toThrow(/exactly 2 children/);
  });
});
