import { ExecutionPlanNode } from '../../types/execution-plan.types';
import { NodeInfo } from '../types/node-info.types';
import { GenerationContext } from '../types/generation-context.types';
import { BaseNodeGenerator } from './base-node.generator';
import { NODE_DIMENSIONS, FONT_SIZES, FONT_FAMILIES, TEXT_HEIGHTS } from '../constants';
import { listContent, splitTopLevel } from '../../parsers/plan-text';
import { textWidth, wrapLabel } from '../utils/adaptive-layout';

/** `partitions` is the analyzed output partition count, when one is established. */
export interface LeafNodeOptions {
  details: (node: ExecutionPlanNode, partitions?: number) => string[];
  /** Undefined draws one arrow whose stream count is unknown. */
  outputArrows: (node: ExecutionPlanNode, partitions?: number) => number | undefined;
  /** Labels on the output arrow; none by default. */
  outputColumns?: string[];
  /** Widen the box to fit each detail line, up to the fitted maximum; wrap longer lines. */
  fitDetailsWidth?: boolean;
}

/**
 * Box width and the detail lines wrapped to it. Text that overflows would make the adaptive
 * layout re-wrap it, which keeps at most six lines.
 */
function fitDetails(details: string[]): { width: number; lines: string[] } {
  const widest = Math.max(0, ...details.map((line) => textWidth(line, FONT_SIZES.DETAILS)));
  // The adaptive layout insets text by 12px on each side.
  const width = Math.min(NODE_DIMENSIONS.MAX_FITTED_WIDTH,
    Math.max(NODE_DIMENSIONS.DATASOURCE_WIDTH, Math.ceil(widest) + 24));
  const lines = details.flatMap((line) =>
    wrapLabel(line, width - 24, FONT_SIZES.DETAILS, Number.POSITIVE_INFINITY).split('\n'));
  return { width, lines };
}

/**
 * Shared leaf box for childless operators such as EmptyExec, ValuesExec and the DML count results.
 * No file-group ellipses. Output arrow count is operator-specific.
 */
export class LeafNodeGenerator extends BaseNodeGenerator {
  constructor(private readonly options: LeafNodeOptions) {
    super();
  }

  generate(
    node: ExecutionPlanNode,
    x: number,
    y: number,
    _isRoot: boolean,
    context: GenerationContext
  ): NodeInfo {
    const partitions = context.partitionCounts?.get(node)?.value;
    const printed = this.options.details(node, partitions);
    const { width: nodeWidth, lines: details } = this.options.fitDetailsWidth ?
      fitDetails(printed) : { width: NODE_DIMENSIONS.DATASOURCE_WIDTH, lines: printed };
    const detailsTop = 35;
    const detailsHeight = details.length * TEXT_HEIGHTS.DETAILS_LINE;
    const nodeHeight = Math.max(NODE_DIMENSIONS.DEFAULT_HEIGHT, detailsTop + detailsHeight + 10);

    const rectId = context.idGenerator.generateId();
    context.elements.push(
      context.elementFactory.createRectangle({
        id: rectId,
        x,
        y,
        width: nodeWidth,
        height: nodeHeight,
        strokeColor: context.config.nodeColor,
        roundnessType: 3,
      })
    );

    context.elements.push(
      context.elementFactory.createText({
        id: context.idGenerator.generateId(),
        x,
        y: y + 5,
        width: nodeWidth,
        height: TEXT_HEIGHTS.OPERATOR,
        text: node.operator,
        fontSize: FONT_SIZES.OPERATOR,
        fontFamily: FONT_FAMILIES.BOLD,
        textAlign: 'center',
        verticalAlign: 'top',
        containerId: rectId,
        strokeColor: context.config.nodeColor,
      })
    );

    if (details.length > 0) {
      context.elements.push(
        context.elementFactory.createText({
          id: context.idGenerator.generateId(),
          x: x + 10,
          y: y + 35,
          width: nodeWidth - 20,
          height: details.length * TEXT_HEIGHTS.DETAILS_LINE,
          text: details.join('\n'),
          fontSize: FONT_SIZES.DETAILS,
          fontFamily: FONT_FAMILIES.NORMAL,
          textAlign: 'center',
          verticalAlign: 'top',
          strokeColor: context.config.nodeColor,
        })
      );
    }

    const streams = this.options.outputArrows(node, partitions);
    const arrowCount = Math.max(0, streams ?? 1);
    const { positions, fullCount } = context.arrowCalculator.calculateOutputArrowPositions(
      arrowCount,
      x,
      nodeWidth
    );

    return {
      x,
      y,
      width: nodeWidth,
      height: nodeHeight,
      rectId,
      inputArrowCount: fullCount,
      inputArrowPositions: positions,
      outputColumns: [...(this.options.outputColumns ?? [])],
      outputSortOrder: [],
      emitsNoStreams: arrowCount === 0,
      streamCountKnown: streams !== undefined,
    };
  }
}

export function emptyLeafOptions(): LeafNodeOptions {
  return {
    details: (node) => {
      if (node.properties?.produce_one_row !== undefined) {
        return [`produce_one_row=${node.properties.produce_one_row}`];
      }
      return ['empty'];
    },
    // One tree edge to the parent so EmptyExec is not a floating box.
    // Root plans still draw no outgoing arrows (root never does).
    outputArrows: () => 1,
  };
}

export function placeholderLeafOptions(): LeafNodeOptions {
  return {
    details: () => ['produce_one_row=true'],
    outputArrows: () => 1,
  };
}

export function memoryLeafOptions(): LeafNodeOptions {
  return {
    details: (node) => {
      const lines: string[] = [];
      if (node.properties?.partitions) {
        lines.push(`partitions=${node.properties.partitions}`);
      }
      if (node.properties?.partition_sizes) {
        lines.push(`partition_sizes=${node.properties.partition_sizes}`);
      }
      return lines;
    },
    outputArrows: (node) => {
      const raw = node.properties?.partitions;
      if (!raw) {
        return 1;
      }
      const parsed = parseInt(raw.replace(/[^\d]/g, ''), 10);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
    },
  };
}

export function explainLeafOptions(): LeafNodeOptions {
  return {
    details: () => [],
    outputArrows: () => 1,
  };
}

export function workTableLeafOptions(): LeafNodeOptions {
  return {
    details: (node) => (node.properties?.name ? [`name=${node.properties.name}`] : []),
    outputArrows: () => 1,
  };
}

export function materializedCteScanLeafOptions(): LeafNodeOptions {
  return {
    details: (node, partitions) => {
      const lines: string[] = [];
      if (node.properties?.name) {
        lines.push(`name=${node.properties.name}`);
      }
      if (node.properties?.projection) {
        lines.push(`projection=${node.properties.projection}`);
      }
      if (partitions === undefined) {
        lines.push('partitions: unknown');
      }
      return lines;
    },
    // EXPLAIN never prints the scan's target_partitions; only consumer metadata can set it.
    outputArrows: (_node, partitions) => partitions,
  };
}

function parsePartitionCount(raw: string | undefined): number {
  if (!raw) {
    return 1;
  }
  const arrayMatch = raw.match(/\[([^\]]*)\]/);
  if (arrayMatch) {
    const count = arrayMatch[1].split(',').filter((part) => part.trim().length > 0).length;
    return count > 0 ? count : 1;
  }
  const parsed = parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export function streamingTableLeafOptions(): LeafNodeOptions {
  return {
    details: (node) => {
      const lines: string[] = [];
      if (node.properties?.partition_sizes) {
        lines.push(`partition_sizes=${node.properties.partition_sizes}`);
      }
      if (node.properties?.projection) {
        lines.push(`projection=${node.properties.projection}`);
      }
      if (node.properties?.infinite_source) {
        lines.push(`infinite_source=${node.properties.infinite_source}`);
      }
      if (node.properties?.fetch) {
        lines.push(`fetch=${node.properties.fetch}`);
      }
      return lines;
    },
    outputArrows: (node) => parsePartitionCount(node.properties?.partition_sizes),
  };
}

/** A header and one line per top-level list item, with `@N` column indices removed. */
function listLines(name: string, value: string): string[] {
  const items = splitTopLevel(listContent(value)).map((item) => item.replace(/@\d+/g, ''));
  return items.length > 0 ? [`${name}=`, ...items] : [`${name}=${value}`];
}

/**
 * In-memory DML results: one partition holding a single `count` row. DataFusion 55
 * changed the rows while planning and prints only `rows_affected`; later versions
 * print the assignments and predicate conjuncts that execution applies.
 */
export function dmlCountLeafOptions(): LeafNodeOptions {
  return {
    details: (node) => {
      const properties = node.properties ?? {};
      if (properties.rows_affected !== undefined) {
        return [`rows_affected=${properties.rows_affected}`];
      }
      const assignments = properties.set === undefined ? [] : listLines('set', properties.set);
      const predicate = properties.predicate === undefined ?
        ['all rows (no predicate)'] : listLines('predicate', properties.predicate);
      return [...assignments, ...predicate];
    },
    outputArrows: () => 1,
    outputColumns: ['count'],
    fitDetailsWidth: true,
  };
}
