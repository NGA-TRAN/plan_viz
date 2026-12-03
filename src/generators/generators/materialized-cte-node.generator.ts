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
  HASH_TABLE_DIMENSIONS,
} from '../constants';

type EndPoint = [x: number, y: number];

/**
 * MaterializedCteExec: CTE body (left) and continuation (right).
 * The body runs once into a buffer that the CTE's MaterializedCteScanExec leaves
 * replay, so body streams end at the buffer glyph. The output is the continuation's.
 */
export class MaterializedCteNodeGenerator extends BaseNodeGenerator {
  generate(
    node: ExecutionPlanNode,
    x: number,
    y: number,
    _isRoot: boolean,
    context: GenerationContext
  ): NodeInfo {
    if (node.children.length !== 2) {
      throw new Error(
        `MaterializedCteExec must have exactly 2 children, but found ${node.children.length}`
      );
    }

    const nodeWidth = NODE_DIMENSIONS.DATASOURCE_WIDTH;
    const nodeHeight = NODE_DIMENSIONS.HASH_JOIN_HEIGHT;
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

    if (node.properties?.name) {
      context.elements.push(
        context.elementFactory.createText({
          id: context.idGenerator.generateId(),
          x: x + 10,
          y: y + 35,
          width: nodeWidth - 20,
          height: TEXT_HEIGHTS.DETAILS_LINE,
          text: `name=${node.properties.name}`,
          fontSize: FONT_SIZES.DETAILS,
          fontFamily: FONT_FAMILIES.NORMAL,
          textAlign: 'center',
          verticalAlign: 'top',
          strokeColor: context.config.nodeColor,
        })
      );
    }

    // The buffer sits over the body side so continuation arrows never appear to fill it.
    const buffer = {
      id: context.idGenerator.generateId(),
      x: x + 16,
      y: y + HASH_TABLE_DIMENSIONS.Y_OFFSET,
      width: HASH_TABLE_DIMENSIONS.WIDTH,
      height: HASH_TABLE_DIMENSIONS.HEIGHT,
    };
    context.elements.push(
      context.elementFactory.createEllipse({
        ...buffer,
        strokeColor: context.config.nodeColor,
        backgroundColor: 'transparent',
        roundnessType: 2,
      })
    );
    context.elements.push(
      context.elementFactory.createText({
        id: context.idGenerator.generateId(),
        x: buffer.x + buffer.width / 2 - 30,
        y: buffer.y + buffer.height / 2 - 9.2,
        width: 60,
        height: 18.4,
        text: 'buffer',
        fontSize: FONT_SIZES.HASH_TABLE,
        fontFamily: FONT_FAMILIES.NORMAL,
        textAlign: 'center',
        verticalAlign: 'middle',
        strokeColor: context.config.nodeColor,
        autoResize: true,
        lineHeight: 1.15,
      })
    );

    // Adaptive layout packs equal-width siblings at this offset; column labels move
    // with their child, so starting there keeps them beside their arrows.
    const childOffset = (nodeWidth + context.config.horizontalSpacing) / 2;
    const childY = y + nodeHeight + context.config.verticalSpacing;
    const bodyInfo = context.generateChildNode(node.children[0], x - childOffset, childY, false);
    const continuationInfo = context.generateChildNode(
      node.children[1],
      x + childOffset,
      childY,
      false
    );

    const bufferCenterX = buffer.x + buffer.width / 2;
    const bufferCenterY = buffer.y + buffer.height / 2;
    this.drawSide(context, bodyInfo, childY, 'left', buffer.id, (starts) =>
      starts.map((startX) => context.geometryUtils.getEllipseEdgePoint(
        startX,
        childY,
        bufferCenterX,
        bufferCenterY,
        buffer.width,
        buffer.height
      ))
    );
    const parentBottomY = y + nodeHeight;
    this.drawSide(context, continuationInfo, childY, 'right', rectId, (starts) =>
      context.arrowCalculator
        .distributeArrows(starts.length, x + nodeWidth / 2 + 30, x + nodeWidth - 20)
        .map((endX): EndPoint => [endX, parentBottomY])
    );

    const { positions, fullCount } = context.arrowCalculator.calculateOutputArrowPositions(
      Math.max(1, continuationInfo.inputArrowCount),
      x,
      nodeWidth
    );

    return {
      x,
      y: Math.max(bodyInfo.y + bodyInfo.height, continuationInfo.y + continuationInfo.height),
      width: nodeWidth,
      height: nodeHeight,
      rectId,
      inputArrowCount: fullCount,
      inputArrowPositions: positions,
      outputColumns: [...continuationInfo.outputColumns],
      outputSortOrder: [...continuationInfo.outputSortOrder],
      streamCountKnown: continuationInfo.streamCountKnown,
    };
  }

  private drawSide(
    context: GenerationContext,
    childInfo: NodeInfo,
    childY: number,
    side: 'left' | 'right',
    targetId: string,
    endPoints: (starts: number[]) => EndPoint[]
  ): void {
    const count = Math.max(1, childInfo.inputArrowCount);
    const indices = visiblePartitions(count);
    const centerWidth = childInfo.width * 0.6;
    const startLeft = childInfo.x + childInfo.width / 2 - centerWidth / 2;
    const starts = context.arrowCalculator.distributeArrows(
      indices.length,
      startLeft,
      startLeft + centerWidth
    );
    const ends = endPoints(starts);

    starts.forEach((startX, i) => {
      const arrowId = context.idGenerator.generateId();
      const arrow = context.elementFactory.createArrow({
        id: arrowId,
        startX,
        startY: childY,
        endX: ends[i][0],
        endY: ends[i][1],
        childRectId: childInfo.rectId,
        parentRectId: targetId,
        strokeColor: context.config.arrowColor,
      });
      if (indices.length < count) {
        arrow.customData = {
          partitionSeries: context.nodeGroupId + ':' + side,
          partitionIndex: indices[i],
          partitionTotal: count,
        };
      }
      context.elements.push(arrow);
      this.bindArrowToElements(context, arrowId, [childInfo.rectId, targetId]);
    });

    const outer = side === 'left' ? 0 : starts.length - 1;
    this.placeJoinSideColumnLabels(
      context,
      childInfo.outputColumns,
      childInfo.outputSortOrder,
      side,
      starts[outer],
      childY,
      ends[outer][0],
      ends[outer][1],
      childInfo.groupId
    );
  }
}
