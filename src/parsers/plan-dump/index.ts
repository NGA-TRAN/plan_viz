/**
 * Decoder and ASCII formatter for DataFusion Distributed plan dumps
 * (base64 + zstd with dictionary + protobuf `metrics.StageDump`).
 */

import { fromBinary } from '@bufbuild/protobuf';
import { createDCtx, decompressUsingDict, init as initZstd } from './zstd-loader';
import { decodeBase64, isBase64Zstd } from './base64';
import { PlanDump, StageDump, StageDumpSchema } from './generated/metrics_pb';
import { DecodedMetricEntry, formatMetricEntries, undumpMetrics } from './metrics';
import { getPlanDumpDictionaryBytes } from './plan-dump-dict';
import { DecodedPlanDumpTextResult } from '../plan-dump-registry';

const LEAF_DISPLAY = 'DistributedLeafExec:';
const BOX_FOOTER = '└' + '─'.repeat(50);

export interface DecodedPlanDump {
  display: string;
  metrics: DecodedMetricEntry[];
  children: DecodedPlanDump[];
  inputStage?: DecodedStageDump;
}

export interface DecodedStageDump {
  stageId: number;
  tasks: number;
  partitions: number;
  metrics: DecodedMetricEntry[];
  plan?: DecodedPlanDump;
}

let cachedDctx: number | null = null;
let initializedWasmPath: string | undefined;
let initPromise: Promise<number> | null = null;

/**
 * Initializes the Zstandard WASM decoder for `plan_dump.zdict`.
 * Must be awaited once before calling synchronous APIs (`decodePlanDumpSync`,
 * `convertPlanToExcalidraw`, `PlanDocumentParser.parse`) on plan dumps.
 * Async APIs (`decodePlanDump`, `inspectPlan`, `analyzePlan`, `convertPlanView`, CLI)
 * call this automatically.
 */
export async function initPlanDumpDecoder(wasmPath?: string): Promise<void> {
  if (cachedDctx !== null || initPromise !== null) {
    if (wasmPath !== undefined && wasmPath !== initializedWasmPath) {
      throw new Error(
        `Plan dump decoder is already initialized with ${initializedWasmPath ?? 'the default WASM path'}; cannot reinitialize with "${wasmPath}".`
      );
    }
    if (cachedDctx !== null) return;
    await initPromise;
    return;
  }
  initializedWasmPath = wasmPath;
  initPromise = initZstd(wasmPath)
    .then(() => {
      cachedDctx = createDCtx();
      return cachedDctx;
    })
    .catch((error) => {
      initPromise = null;
      initializedWasmPath = undefined;
      throw error;
    });
  await initPromise;
}

/**
 * Returns true if `input` looks like a base64-encoded Zstandard plan dump
 * produced by `datafusion_distributed::generate_plan_dump`.
 */
export function isPlanDump(input: string): boolean {
  return isBase64Zstd(input);
}

function decodePlanNode(proto: PlanDump): DecodedPlanDump {
  return {
    display: proto.display,
    metrics: undumpMetrics(proto.metrics),
    children: proto.children.map(decodePlanNode),
    inputStage: proto.inputStage ? decodeStageNode(proto.inputStage) : undefined,
  };
}

function decodeStageNode(proto: StageDump): DecodedStageDump {
  return {
    stageId: Number(proto.stageId),
    tasks: Number(proto.tasks),
    partitions: Number(proto.partitions),
    metrics: undumpMetrics(proto.metrics),
    plan: proto.planDump ? decodePlanNode(proto.planDump) : undefined,
  };
}

function formatZstdError(error: unknown): string {
  const detail = error instanceof Error ? error.message : String(error);
  const codeMatch = detail.match(/code\s+(-?\d+)/i);
  if (codeMatch) {
    const code = Number(codeMatch[1]);
    // zstd error -72 is ZSTD_error_srcSize_wrong (typically a truncated dump).
    if (code === -72) {
      return `Plan dump appears truncated or corrupted (zstd error ${code})`;
    }
    return `Plan dump appears truncated or corrupted (zstd decode error ${code})`;
  }
  return `Plan dump appears truncated or corrupted: ${detail}`;
}

function decodeWithDctx(dctx: number, input: string): DecodedStageDump {
  const compressed = decodeBase64(input);
  let protoBytes: Uint8Array;
  try {
    protoBytes = decompressUsingDict(dctx, compressed, getPlanDumpDictionaryBytes());
  } catch (error) {
    throw new Error(formatZstdError(error));
  }
  let stageProto: StageDump;
  try {
    stageProto = fromBinary(StageDumpSchema, protoBytes);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Plan dump appears truncated or corrupted: invalid protobuf (${detail})`);
  }
  const decoded = decodeStageNode(stageProto);
  if (!decoded.plan) {
    throw new Error('Plan dump does not contain a root execution plan');
  }
  return decoded;
}

/**
 * Decodes a base64 + zstd + protobuf DataFusion Distributed plan dump
 * into a structured stage/operator tree with decompressed metrics.
 */
export async function decodePlanDump(input: string): Promise<DecodedStageDump> {
  await initPlanDumpDecoder();
  return decodeWithDctx(cachedDctx!, input);
}

/**
 * Synchronous variant of `decodePlanDump`. Requires `await initPlanDumpDecoder()`
 * to have completed first.
 */
export function decodePlanDumpSync(input: string): DecodedStageDump {
  if (cachedDctx === null) {
    throw new Error(
      'Plan dump decoder is not initialized; await initPlanDumpDecoder() first or use an async API (convertPlanView, inspectPlan, decodePlanDump).'
    );
  }
  return decodeWithDctx(cachedDctx, input);
}

function collectInputStages(plan: DecodedPlanDump, out: DecodedStageDump[]): void {
  if (plan.inputStage) {
    out.push(plan.inputStage);
  }
  for (const child of plan.children) {
    collectInputStages(child, out);
  }
}

function recordLineAccuracies(
  lineIndex: number,
  entries: DecodedMetricEntry[],
  accuracyByLine: Map<number, Map<string, number>>
): void {
  let lineMap = accuracyByLine.get(lineIndex);
  for (const entry of entries) {
    if (entry.relativeAccuracy > 0) {
      if (!lineMap) {
        lineMap = new Map();
        accuracyByLine.set(lineIndex, lineMap);
      }
      const existing = lineMap.get(entry.name);
      if (existing === undefined || entry.relativeAccuracy > existing) {
        lineMap.set(entry.name, entry.relativeAccuracy);
      }
    }
  }
}

function formatPlanLines(
  plan: DecodedPlanDump,
  indent: number,
  perTask: boolean,
  out: string[],
  accuracyByLine: Map<number, Map<string, number>>,
  lineOffset: number
): void {
  const pad = ' '.repeat(indent);

  if (perTask && plan.display === LEAF_DISPLAY) {
    out.push(pad + plan.display);
    const byTask = new Map<number, DecodedMetricEntry[]>();
    for (const entry of plan.metrics) {
      const list = byTask.get(entry.task);
      if (list) list.push(entry);
      else byTask.set(entry.task, [entry]);
    }
    for (let taskIdx = 0; taskIdx < plan.children.length; taskIdx++) {
      const variant = plan.children[taskIdx];
      const taskMetrics = byTask.get(taskIdx);
      const suffix = taskMetrics && taskMetrics.length > 0 ?
        `, metrics=[${formatMetricEntries(taskMetrics, true)}]` :
        '';
      const lineIdx = lineOffset + out.length;
      out.push(' '.repeat(indent + 2) + variant.display + suffix);
      if (taskMetrics) {
        recordLineAccuracies(lineIdx, taskMetrics, accuracyByLine);
      }
    }
    return;
  }

  const metricsStr = formatMetricEntries(plan.metrics, perTask);
  const suffix = metricsStr ? `, metrics=[${metricsStr}]` : '';
  const lineIdx = lineOffset + out.length;
  out.push(pad + plan.display + suffix);
  recordLineAccuracies(lineIdx, plan.metrics, accuracyByLine);

  if (plan.inputStage) {
    return;
  }
  for (const child of plan.children) {
    formatPlanLines(child, indent + 2, perTask, out, accuracyByLine, lineOffset);
  }
}

function formatDistributedStage(
  stage: DecodedStageDump,
  depth: number,
  isHead: boolean,
  out: string[],
  accuracyByLine: Map<number, Map<string, number>>
): void {
  if (!stage.plan) {
    throw new Error(`Plan dump stage ${stage.stageId} is missing its local plan`);
  }
  const prefix = '  '.repeat(depth);
  const stageMetrics = formatMetricEntries(stage.metrics, !isHead && stage.tasks > 1);
  const headerLineIdx = out.length;

  if (isHead) {
    const header = stageMetrics ?
      `${prefix}┌───── DistributedExec ── ${stageMetrics}` :
      `${prefix}┌───── DistributedExec`;
    out.push(header);
  } else {
    const base = `${prefix}┌───── Stage ${stage.stageId} ── tasks=${stage.tasks}, partitions=${stage.partitions}`;
    out.push(stageMetrics ? `${base} ${stageMetrics}` : base);
  }
  recordLineAccuracies(headerLineIdx, stage.metrics, accuracyByLine);

  const bodyLines: string[] = [];
  // Non-head stages keep per-task `{task:value}` maps even when tasks=1 so distributed
  // metric attribution places every worker stage in the same per-instance cohort.
  formatPlanLines(stage.plan, 0, !isHead, bodyLines, accuracyByLine, out.length);
  for (const line of bodyLines) {
    out.push(`${prefix}│ ${line}`);
  }
  out.push(`${prefix}${BOX_FOOTER}`);

  const inputs: DecodedStageDump[] = [];
  collectInputStages(stage.plan, inputs);
  for (const inputStage of inputs) {
    formatDistributedStage(inputStage, depth + 1, false, out, accuracyByLine);
  }
}

/**
 * Formats a decoded `StageDump` as DataFusion / DataFusion Distributed ASCII plan text
 * (`display_plan_ascii` format) along with per-line metric relative accuracy metadata.
 */
export function formatPlanDumpWithMetadata(head: DecodedStageDump): DecodedPlanDumpTextResult {
  if (!head.plan) {
    throw new Error('Plan dump does not contain a root execution plan');
  }
  const inputs: DecodedStageDump[] = [];
  collectInputStages(head.plan, inputs);

  const lines: string[] = [];
  const metricAccuracyByLine = new Map<number, Map<string, number>>();
  if (inputs.length === 0) {
    formatPlanLines(head.plan, 0, false, lines, metricAccuracyByLine, 0);
  } else {
    formatDistributedStage(head, 0, true, lines, metricAccuracyByLine);
  }
  return { text: lines.join('\n'), metricAccuracyByLine };
}

/**
 * Formats a decoded `StageDump` as DataFusion / DataFusion Distributed ASCII plan text
 * (`display_plan_ascii` format) suitable for `PlanDocumentParser` and `plan-view.service`.
 */
export function formatPlanDumpAsAscii(head: DecodedStageDump): string {
  return formatPlanDumpWithMetadata(head).text;
}

/**
 * Decodes a base64 + zstd + protobuf plan dump string directly into ASCII plan text.
 */
export async function decodePlanDumpToText(input: string): Promise<string> {
  return formatPlanDumpAsAscii(await decodePlanDump(input));
}

/**
 * Synchronous variant of `decodePlanDumpToText`. Requires `await initPlanDumpDecoder()` first.
 */
export function decodePlanDumpToTextSync(input: string): string {
  return formatPlanDumpAsAscii(decodePlanDumpSync(input));
}

/** Internal helper returning both ASCII text and per-line metric relative accuracy metadata. */
export async function decodePlanDumpToResult(input: string): Promise<DecodedPlanDumpTextResult> {
  return formatPlanDumpWithMetadata(await decodePlanDump(input));
}

/** Synchronous internal helper returning both ASCII text and per-line metric relative accuracy metadata. */
export function decodePlanDumpToResultSync(input: string): DecodedPlanDumpTextResult {
  return formatPlanDumpWithMetadata(decodePlanDumpSync(input));
}

export type { DecodedMetricEntry } from './metrics';
