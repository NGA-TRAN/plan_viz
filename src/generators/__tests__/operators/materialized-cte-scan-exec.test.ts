import { ExecutionPlanParser } from '../../../parsers/execution-plan.parser';
import {
  ExcalidrawArrow, ExcalidrawData, ExcalidrawElement,
} from '../../../types/excalidraw.types';
import { LeafNodeGenerator } from '../../generators/leaf-node.generator';
import { ExcalidrawGenerator } from '../../excalidraw.generator';
import { textWidth } from '../../utils/adaptive-layout';
import { TestHelpers } from '../utils/test-helpers';

describe('ExcalidrawGenerator - MaterializedCteScanExec', () => {
  let generator: ExcalidrawGenerator;

  beforeEach(() => {
    generator = TestHelpers.createGenerator();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function render(text: string): ExcalidrawData {
    return generator.generate(new ExecutionPlanParser().parse(text).root);
  }

  function scanBox(scene: ExcalidrawData): ExcalidrawElement {
    const title = TestHelpers.findElementByText(scene.elements, 'MaterializedCteScanExec');
    const rectangle = scene.elements.find((element) => element.id === title?.containerId);
    if (!rectangle || rectangle.type !== 'rectangle') {
      throw new Error('Missing one-line scan title');
    }
    return rectangle;
  }

  function scanDetails(scene: ExcalidrawData): string[] {
    const box = scanBox(scene);
    return TestHelpers.getTextElements(scene.elements)
      .filter((text) => !text.containerId && text.y > box.y && text.y < box.y + box.height &&
        text.x >= box.x && text.x + text.width <= box.x + box.width)
      .map((text) => text.text);
  }

  function arrowsFrom(scene: ExcalidrawData, source: ExcalidrawElement): ExcalidrawArrow[] {
    return scene.elements.filter((element): element is ExcalidrawArrow =>
      element.type === 'arrow' && element.startBinding?.elementId === source.id
    );
  }

  it('renders a leaf with a one-line title and its name', () => {
    const scene = render('MaterializedCteScanExec: name=c');
    const box = scanBox(scene);
    expect(textWidth('MaterializedCteScanExec', 20)).toBeLessThanOrEqual(box.width - 20);
    expect(scanDetails(scene)).toEqual(['name=c\npartitions: unknown']);
  });

  it('prints a projection when the plan has one', () => {
    const scene = render(
      'MaterializedCteScanExec: name=w, projection=[a, b], metrics=[output_rows=4]'
    );
    expect(scanDetails(scene)).toEqual(['name=w\nprojection=[a, b]\npartitions: unknown']);
  });

  it('draws one output arrow whose count stays unknown', () => {
    const spy = jest.spyOn(LeafNodeGenerator.prototype, 'generate');
    const scene = render('ProjectionExec: expr=[k@0 as k]\n  MaterializedCteScanExec: name=c');
    expect(arrowsFrom(scene, scanBox(scene))).toHaveLength(1);
    expect(spy.mock.results[0].value).toMatchObject({
      inputArrowCount: 1, outputColumns: [], outputSortOrder: [], streamCountKnown: false,
    });
  });

  it('uses a consumer input count and then omits the unknown note', () => {
    const scene = render('RepartitionExec: partitioning=Hash([g@0], 4), input_partitions=4\n' +
      '  ProjectionExec: expr=[g@0 as g]\n' +
      '    MaterializedCteScanExec: name=c');
    expect(arrowsFrom(scene, scanBox(scene))).toHaveLength(4);
    expect(scanDetails(scene)).toEqual(['name=c']);
  });

  it('does not take the body count of its producer', () => {
    const scene = render('MaterializedCteExec: name=c\n' +
      '  RepartitionExec: partitioning=RoundRobinBatch(4), input_partitions=1\n' +
      '    EmptyExec\n' +
      '  MaterializedCteScanExec: name=c');
    expect(arrowsFrom(scene, scanBox(scene))).toHaveLength(1);
    expect(scanDetails(scene)).toEqual(['name=c\npartitions: unknown']);
  });
});
