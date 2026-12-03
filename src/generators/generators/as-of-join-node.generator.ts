import { listContent, splitTopLevel, withoutColumnIndex } from '../../parsers/plan-text';
import { ExecutionPlanNode } from '../../types/execution-plan.types';
import { NodeInfo } from '../types/node-info.types';
import { GenerationContext } from '../types/generation-context.types';
import { BaseNodeGenerator } from './base-node.generator';
import { visiblePartitions } from '../utils/visible-partitions';
import {
  NODE_DIMENSIONS,
  FONT_SIZES,
  FONT_FAMILIES,
  TEXT_HEIGHTS,
  ARROW_CONSTANTS,
} from '../constants';

/**
 * AsOfJoinExec (DataFusion 56): broadcast, left-preserving ASOF join.
 * The single right partition is collected once and shared by every left
 * partition, so output streams and order follow the left input. No hash table.
 */
export class AsOfJoinNodeGenerator extends BaseNodeGenerator {
  generate(
    node: ExecutionPlanNode,
    x: number,
    y: number,
    _isRoot: boolean,
    context: GenerationContext
  ): NodeInfo {
    const nodeWidth = NODE_DIMENSIONS.DATASOURCE_WIDTH;
    const nodeHeight = NODE_DIMENSIONS.SORT_MERGE_JOIN_HEIGHT;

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
        text: 'AsOfJoinExec',
        fontSize: FONT_SIZES.OPERATOR,
        fontFamily: FONT_FAMILIES.BOLD,
        textAlign: 'center',
        verticalAlign: 'top',
        containerId: rectId,
        strokeColor: context.config.nodeColor,
      })
    );

    // DataFusion prints `on` and `match` with fmt_sql, so they carry no column indices.
    const details: string[] = [];
    if (node.properties?.on !== undefined) {
      details.push(`on=${node.properties.on}`);
    }
    if (node.properties?.match !== undefined) {
      details.push(`match=${node.properties.match}`);
    }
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

    if (node.children.length !== 2) {
      throw new Error(
        `AsOfJoinExec must have exactly 2 children, but found ${node.children.length}`
      );
    }

    const childY = y + nodeHeight + context.config.verticalSpacing;
    const leftX = x - nodeWidth - context.config.horizontalSpacing;
    const rightX = x + nodeWidth + context.config.horizontalSpacing;
    const leftInfo = context.generateChildNode(node.children[0], leftX, childY, false);
    const rightInfo = context.generateChildNode(node.children[1], rightX, childY, false);

    // Left streams land on the left half of the central region and the right
    // input on the right half, so the two inputs never cross.
    const centerWidth = nodeWidth * ARROW_CONSTANTS.CENTRAL_REGION_RATIO;
    const centerLeft = x + (nodeWidth - centerWidth) / 2;
    const middle = x + nodeWidth / 2;
    const parentBottomY = y + nodeHeight;
    this.drawSideArrows(
      context,
      leftInfo,
      childY,
      parentBottomY,
      centerLeft,
      middle,
      rectId,
      'left'
    );
    this.drawSideArrows(
      context,
      rightInfo,
      childY,
      parentBottomY,
      middle,
      centerLeft + centerWidth,
      rectId,
      'right'
    );

    const outputColumns = this.joinOutputColumns(
      node,
      leftInfo.outputColumns,
      rightInfo.outputColumns,
      context
    );
    const outputStreams = this.streamCount(leftInfo);
    const { positions: outputArrowPositions, fullCount } =
      context.arrowCalculator.calculateOutputArrowPositions(outputStreams, x, nodeWidth);

    return {
      x,
      y: Math.max(leftInfo.y + leftInfo.height, rightInfo.y + rightInfo.height),
      width: nodeWidth,
      height: nodeHeight,
      rectId,
      inputArrowCount: fullCount,
      inputArrowPositions: outputArrowPositions,
      outputColumns,
      outputSortOrder: this.leftOrderAfterProjection(leftInfo, node.properties?.projection),
      emitsNoStreams: outputStreams === 0,
    };
  }

  /** A child known to emit no streams draws none; otherwise at least one. */
  private streamCount(childInfo: NodeInfo): number {
    return childInfo.emitsNoStreams ? 0 : Math.max(1, childInfo.inputArrowCount);
  }

  private drawSideArrows(
    context: GenerationContext,
    childInfo: NodeInfo,
    childY: number,
    parentBottomY: number,
    endLeft: number,
    endRight: number,
    parentRectId: string,
    side: 'left' | 'right'
  ): void {
    const streams = this.streamCount(childInfo);
    if (streams === 0) {
      return;
    }
    const indices = visiblePartitions(streams);
    const centerWidth = childInfo.width * ARROW_CONSTANTS.CENTRAL_REGION_RATIO;
    const startLeft = childInfo.x + childInfo.width / 2 - centerWidth / 2;
    const startPositions = context.arrowCalculator.distributeArrows(
      indices.length,
      startLeft,
      startLeft + centerWidth
    );
    const endPositions = context.arrowCalculator.distributeArrows(indices.length, endLeft, endRight);

    indices.forEach((partitionIndex, i) => {
      const arrow = context.elementFactory.createArrow({
        id: context.idGenerator.generateId(),
        startX: startPositions[i],
        startY: childY,
        endX: endPositions[i],
        endY: parentBottomY,
        childRectId: childInfo.rectId,
        parentRectId,
        strokeColor: context.config.arrowColor,
      });
      if (indices.length < streams) {
        arrow.customData = {
          partitionSeries: context.nodeGroupId + ':' + side,
          partitionIndex,
          partitionTotal: streams,
        };
      }
      context.elements.push(arrow);
      this.bindArrowToElements(context, arrow.id, [childInfo.rectId, parentRectId]);
    });

    const outerIndex = side === 'left' ? 0 : indices.length - 1;
    this.placeJoinSideColumnLabels(
      context,
      childInfo.outputColumns,
      childInfo.outputSortOrder,
      side,
      startPositions[outerIndex],
      childY,
      endPositions[outerIndex],
      parentBottomY,
      childInfo.groupId
    );
  }

  /**
   * The left order survives (maintains_input_order = [true, false]) up to the
   * first sort column that projection= drops or cannot trace to the left input.
   */
  private leftOrderAfterProjection(leftInfo: NodeInfo, projection?: string): string[] {
    if (projection === undefined) {
      return [...leftInfo.outputSortOrder];
    }
    const entries = splitTopLevel(listContent(projection));
    const order: string[] = [];
    for (const column of leftInfo.outputSortOrder) {
      const matches = entries.filter((entry) => withoutColumnIndex(entry) === column);
      const index = matches.length === 1 ? matches[0].match(/@(\d+)$/)?.[1] : undefined;
      // Indices address the left-then-right join schema, so a left column keeps
      // its left index; the name alone may also belong to a right column.
      if (index === undefined || leftInfo.outputColumns[Number(index)] !== column) {
        break;
      }
      order.push(column);
    }
    return order;
  }
}
