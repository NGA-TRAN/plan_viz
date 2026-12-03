import { ExcalidrawGenerator } from '../../excalidraw.generator';
import { TestHelpers } from '../utils/test-helpers';
import { NodeBuilder } from '../builders/node.builder';
import { RepartitionNodeGenerator } from '../../generators/repartition-node.generator';
import { ExecutionPlanParser } from '../../../parsers/execution-plan.parser';
import { NodeInfo } from '../../types/node-info.types';
import { COLORS } from '../../constants';

describe('ExcalidrawGenerator - RepartitionExec', () => {
  let generator: ExcalidrawGenerator;

  beforeEach(() => {
    generator = TestHelpers.createGenerator();
  });

  describe('RepartitionExec operator', () => {
    it('should generate RepartitionExec with hash partitioning', () => {
      const node = NodeBuilder.createRepartitionExec('Hash(Column { name: "col1", index: 0 })');

      const result = generator.generate(node);

      TestHelpers.assertHasOperator(result, 'RepartitionExec');
    });

    it('should handle RepartitionExec with round robin partitioning', () => {
      const node = NodeBuilder.createRepartitionExec('RoundRobinBatch(8)');

      const result = generator.generate(node);
      TestHelpers.assertHasElements(result);
    });

    it('should handle RepartitionExec with children', () => {
      const node = NodeBuilder.createRepartitionExec('Hash(Column { name: "col1", index: 0 })', [
        NodeBuilder.createDataSourceExec({
          file_groups: '1 groups: [[d_1.parquet]]',
        }),
      ]);

      const result = generator.generate(node);
      TestHelpers.assertHasArrows(result);
    });

    it('should display preserve_order=true in red when present', () => {
      const node = NodeBuilder.createRepartitionExec(
        'Hash([col1@0], 4)',
        [
          {
            ...NodeBuilder.createDataSourceExec({
              file_groups: '1 groups: [[d_1.parquet]]',
            }),
            level: 1,
          },
        ],
        { preserve_order: 'true' }
      );

      const result = generator.generate(node);
      const textElements = TestHelpers.getTextElements(result.elements);
      const preserveOrderText = textElements.find((t) => t.text === 'preserve_order=true');
      expect(preserveOrderText).toBeDefined();
      expect(preserveOrderText?.strokeColor).toBe('#8B0000'); // Dark red color
    });

    it('should display sort_exprs with column names when present', () => {
      const node = NodeBuilder.createRepartitionExec(
        'Hash([col1@0], 4)',
        [
          {
            ...NodeBuilder.createDataSourceExec({
              file_groups: '1 groups: [[d_1.parquet]]',
            }),
            level: 1,
          },
        ],
        {
          preserve_order: 'true',
          sort_exprs: 'f_dkey@0 ASC NULLS LAST, timestamp@1 ASC NULLS LAST',
        }
      );

      const result = generator.generate(node);
      const textElements = TestHelpers.getTextElements(result.elements);
      const sortExprsText = textElements.find((t) => t.text === 'sort_exprs=[f_dkey, timestamp]');
      expect(sortExprsText).toBeDefined();
    });

    it('should handle RepartitionExec with 2 input arrows from child', () => {
      const repartitionChild = NodeBuilder.createRepartitionExec('RoundRobinBatch(2)', [
        {
          ...NodeBuilder.createDataSourceExec({
            file_groups: '1 groups: [[d_1.parquet]]',
          }),
          level: 2,
        },
      ]);
      repartitionChild.level = 1;

      const node = NodeBuilder.createRepartitionExec('Hash([col1@0], 4)', [repartitionChild]);

      const result = generator.generate(node);
      TestHelpers.assertHasElements(result);
    });

    it('should handle RepartitionExec with 3+ input arrows from child', () => {
      const repartitionChild = NodeBuilder.createRepartitionExec('RoundRobinBatch(3)', [
        {
          ...NodeBuilder.createDataSourceExec({
            file_groups: '1 groups: [[d_1.parquet]]',
          }),
          level: 2,
        },
      ]);
      repartitionChild.level = 1;

      const node = NodeBuilder.createRepartitionExec('Hash([col1@0], 4)', [repartitionChild]);

      const result = generator.generate(node);
      TestHelpers.assertHasElements(result);
    });

    it('should preserve sort order for non-Hash/RoundRobinBatch partitioning', () => {
      const sortChild = NodeBuilder.createSortExec('[col1@0 ASC]', [
        {
          ...NodeBuilder.createDataSourceExec({
            file_groups: '1 groups: [[d_1.parquet]]',
            output_ordering: '[col1@0 ASC]',
          }),
          level: 2,
        },
      ]);
      sortChild.level = 1;

      const node = NodeBuilder.createRepartitionExec('UnknownPartitioning(4)', [sortChild]);

      const result = generator.generate(node);
      TestHelpers.assertHasElements(result);
    });

    it('should not preserve sort order for Hash partitioning without preserve_order and multiple partitions', () => {
      const sortChild = NodeBuilder.createSortExec('[col1@0 ASC]', [
        {
          ...NodeBuilder.createRepartitionExec('RoundRobinBatch(3)', [
            {
              ...NodeBuilder.createDataSourceExec({
                file_groups: '1 groups: [[d_1.parquet]]',
                output_ordering: '[col1@0 ASC]',
              }),
              level: 3,
            },
          ]),
          level: 2,
        },
      ]);
      sortChild.level = 1;

      const node = NodeBuilder.createRepartitionExec('Hash([col1@0], 4)', [sortChild]);

      const result = generator.generate(node);
      TestHelpers.assertHasElements(result);
    });

    it('should handle RepartitionExec with 2 output arrows', () => {
      const node = NodeBuilder.createRepartitionExec('Hash([col1@0], 2)', [
        {
          ...NodeBuilder.createDataSourceExec({
            file_groups: '1 groups: [[d_1.parquet]]',
          }),
          level: 1,
        },
      ]);

      const result = generator.generate(node);
      TestHelpers.assertHasElements(result);
    });

    it('should handle RepartitionExec with 3+ output arrows', () => {
      const node = NodeBuilder.createRepartitionExec('Hash([col1@0], 3)', [
        {
          ...NodeBuilder.createDataSourceExec({
            file_groups: '1 groups: [[d_1.parquet]]',
          }),
          level: 1,
        },
      ]);

      const result = generator.generate(node);
      TestHelpers.assertHasElements(result);
    });
  });

  describe('Range partitioning', () => {
    const scaled = 'Range([range_key@0 ASC], [(20), (30), (40), (50)], 5, max 6)';
    const streamingScan = 'StreamingTableExec: partition_sizes=3, projection=[range_key, value], ' +
      'output_partitioning=Range([range_key@0 ASC], [(20), (40)], 3, max 6)';
    const orderedScan = (groups: number): string =>
      `DataSourceExec: file_groups={${groups} groups: [` +
      Array.from({ length: groups }, (_, i) => `[q${i}.parquet]`).join(', ') +
      ']}, projection=[range_key, value], output_ordering=[range_key@0 ASC]';
    const render = (plan: string): { texts: string[]; infos: NodeInfo[]; hashTables: number } => {
      const spy = jest.spyOn(RepartitionNodeGenerator.prototype, 'generate');
      const result = generator.generate(new ExecutionPlanParser().parse(plan).root);
      const infos = spy.mock.results.map((call) => call.value as NodeInfo);
      spy.mockRestore();
      return {
        texts: TestHelpers.getTextElements(result.elements).map((text) => text.text),
        infos,
        hashTables: TestHelpers.getEllipses(result.elements)
          .filter((ellipse) => ellipse.strokeColor === COLORS.ORANGE_BORDER).length,
      };
    };

    it('uses the effective partition count, not the retained sample capacity', () => {
      const { infos, hashTables } = render([
        'HashJoinExec: mode=Partitioned, join_type=Inner, on=[(range_key@0, range_key@0)]',
        `  RepartitionExec: partitioning=${scaled}, input_partitions=3`,
        `    ${streamingScan}`,
        `  RepartitionExec: partitioning=${scaled}, input_partitions=3`,
        `    ${streamingScan}`,
      ].join('\n'));
      expect(infos.map((info) => info.inputArrowCount)).toEqual([5, 5]);
      expect(hashTables).toBe(5);
    });

    it.each([
      [scaled, 'Range([range_key], 5)'],
      [
        'Range([CAST(d.d_dkey AS Utf8View)@2 ASC], [(B), (C)], 3)',
        'Range([CAST(d.d_dkey AS Utf8View)], 3)',
      ],
      ['Range([a@0 ASC, b@1 DESC NULLS LAST], [(1, x)], 2)', 'Range([a, b], 2)'],
    ])('labels %s with its keys and effective count like Hash', (partitioning, label) => {
      const { texts } = render(
        `RepartitionExec: partitioning=${partitioning}, input_partitions=3\n  ${streamingScan}`
      );
      expect(texts).toContain(label);
      expect(texts.some((text) => text.includes('@') || text.includes('max '))).toBe(false);
    });

    it.each([
      ['multiple input partitions without preserve_order', 3, '', []],
      ['preserve_order', 3, ', preserve_order=true, sort_exprs=range_key@0 ASC', ['range_key']],
      ['a single input partition', 1, '', ['range_key']],
    ])('keeps the input order only with %s', (_case, groups, flags, order) => {
      const partitioning = 'Range([range_key@0 ASC], [(10), (20), (30)], 4)';
      const { infos } = render(
        `RepartitionExec: partitioning=${partitioning}, input_partitions=${groups}${flags}\n` +
        `  ${orderedScan(groups)}`
      );
      expect(infos.map((info) => info.outputSortOrder)).toEqual([order]);
    });
  });
});

