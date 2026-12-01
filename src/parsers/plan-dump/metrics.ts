/**
 * Decompresses and formats `MetricColumn` values from DataFusion Distributed plan dumps,
 * matching DataFusion's `MetricValue::Display` and `datafusion-distributed`'s
 * `plan_dump_display.rs` (including DDSketch logarithmic bucket decompression).
 * Upstream reference: datafusion-contrib/datafusion-distributed@2525d9ab35939f2d7e4bb330cb913f8c0ddc9133
 */

import { Metric, MetricColumn } from './generated/metrics_pb';

export type MetricValueCase = NonNullable<Metric['value']['case']>;

const I32_MAX = 0x7fffffff;
const U64_MAX = 0xffffffffffffffffn;
const U64_OVERFLOW_F64 = 2 ** 64;

const KB = 1024;
const MB = 1024 * KB;
const GB = 1024 * MB;
const TB = 1024 * GB;

export interface DecodedMetricEntry {
  name: string;
  kind: MetricValueCase;
  task: number;
  values: bigint[];
  formattedValue: string;
  /** Relative accuracy bound from `MetricColumn.relative_accuracy` (0 means exact). */
  relativeAccuracy: number;
  sortKey: number;
}

/**
 * Reverses `compress_value` from `datafusion-distributed` (`plan_dump_generation.rs`),
 * reading a bucket index back as the midpoint of its DDSketch logarithmic bucket.
 */
export function decompressMetricValue(compressed: bigint, relativeAccuracy: number): bigint {
  if (!(relativeAccuracy > 0) || compressed === 0n) {
    return compressed;
  }
  const gamma = 1.0 + (2.0 * relativeAccuracy) / (1.0 - relativeAccuracy);
  const gammaLn = Math.log1p((2.0 * relativeAccuracy) / (1.0 - relativeAccuracy));
  const rawKey = compressed - 1n;
  const key = rawKey > BigInt(I32_MAX) ? I32_MAX : Number(rawKey);
  const value = Math.exp(key * gammaLn) * (2.0 / (1.0 + gamma));
  const rounded = Math.round(value);
  if (!Number.isFinite(rounded) || rounded >= U64_OVERFLOW_F64) {
    return U64_MAX;
  }
  if (rounded <= 0) {
    return 0n;
  }
  return BigInt(rounded);
}

/** Mirrors `datafusion_common::human_readable_size`. */
export function humanReadableSize(bytes: bigint): string {
  const n = Number(bytes);
  if (n >= 2 * TB) return (n / TB).toFixed(1) + ' TB';
  if (n >= 2 * GB) return (n / GB).toFixed(1) + ' GB';
  if (n >= 2 * MB) return (n / MB).toFixed(1) + ' MB';
  if (n >= 2 * KB) return (n / KB).toFixed(1) + ' KB';
  return n.toFixed(1) + ' B';
}

/** Mirrors `datafusion_common::human_readable_count`. */
export function humanReadableCount(count: bigint): string {
  const n = Number(count);
  let value: number;
  let unit: string;
  if (n >= 1_000_000_000_000) {
    value = n / 1_000_000_000_000;
    unit = ' T';
  } else if (n >= 1_000_000_000) {
    value = n / 1_000_000_000;
    unit = ' B';
  } else if (n >= 1_000_000) {
    value = n / 1_000_000;
    unit = ' M';
  } else if (n >= 1_000) {
    value = n / 1_000;
    unit = ' K';
  } else {
    return count.toString();
  }
  return (value >= 100 ? value.toFixed(1) : value.toFixed(2)) + unit;
}

/** Mirrors `datafusion_common::human_readable_duration`. */
export function humanReadableDuration(nanos: bigint): string {
  const n = Number(nanos);
  if (n >= 1_000_000_000) return (n / 1_000_000_000).toFixed(2) + 's';
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(2) + 'ms';
  if (n >= 1_000) return (n / 1_000).toFixed(2) + 'µs';
  return nanos.toString() + 'ns';
}

function formatPruning(pruned: bigint, matched: bigint): string {
  const total = pruned + matched;
  return `${humanReadableCount(total)} total → ${humanReadableCount(matched)} matched`;
}

function formatRatio(part: bigint, total: bigint): string {
  if (total === 0n) return 'N/A';
  const basisPoints = Number((part * 10000n + total / 2n) / total);
  const whole = Math.floor(basisPoints / 100);
  const fractional = basisPoints % 100;
  const pct = fractional === 0 ? `${whole}%` : fractional % 10 === 0 ? `${whole}.${fractional / 10}%` : `${whole}.${String(fractional).padStart(2, '0')}%`;
  return `${pct} (${humanReadableCount(part)}/${humanReadableCount(total)})`;
}

function metricWidth(kind: MetricValueCase): number {
  switch (kind) {
  case 'pruningMetrics':
  case 'ratio':
  case 'customAvgLatency':
    return 2;
  case 'startTimestamp':
  case 'endTimestamp':
  case 'customP50Latency':
  case 'customP75Latency':
  case 'customP95Latency':
  case 'customP99Latency':
    throw new Error(`Metric kind "${kind}" cannot be part of a plan dump`);
  default:
    return 1;
  }
}

function metricName(value: Metric['value']): string {
  switch (value.case) {
  case 'outputRows': return 'output_rows';
  case 'elapsedCompute': return 'elapsed_compute';
  case 'spillCount': return 'spill_count';
  case 'spilledBytes': return 'spilled_bytes';
  case 'spilledRows': return 'spilled_rows';
  case 'currentMemoryUsage': return 'mem_used';
  case 'outputBytes': return 'output_bytes';
  case 'outputBatches': return 'output_batches';
  case 'count':
  case 'gauge':
  case 'time':
  case 'pruningMetrics':
  case 'ratio':
  case 'customMinLatency':
  case 'customMaxLatency':
  case 'customAvgLatency':
  case 'customFirstLatency':
  case 'customBytesCount':
  case 'customP50Latency':
  case 'customP75Latency':
  case 'customP95Latency':
  case 'customP99Latency':
  case 'customMaxGauge':
  case 'peakMemoryUsage':
    return value.value.name;
  default:
    return '';
  }
}

function displaySortKey(kind: MetricValueCase, name: string): number {
  switch (kind) {
  case 'outputRows': return 0;
  case 'elapsedCompute': return 1;
  case 'outputBytes': return 2;
  case 'outputBatches': return 3;
  case 'pruningMetrics':
    if (name === 'files_ranges_pruned_statistics') return 4;
    if (name === 'row_groups_pruned_statistics') return 5;
    if (name === 'row_groups_pruned_bloom_filter') return 6;
    if (name === 'page_index_pages_pruned') return 7;
    if (name === 'page_index_rows_pruned') return 8;
    return 9;
  case 'spillCount': return 10;
  case 'spilledBytes': return 11;
  case 'spilledRows': return 12;
  case 'currentMemoryUsage':
  case 'peakMemoryUsage':
    return 13;
  case 'count':
    if (name === 'page_index_pages_skipped_by_fully_matched' || name === 'limit_pruned_rows') return 8;
    return 14;
  case 'gauge': return 15;
  case 'time': return 16;
  case 'ratio': return 17;
  default: return 20;
  }
}

function formatMetricValue(kind: MetricValueCase, values: bigint[]): string {
  switch (kind) {
  case 'outputRows':
  case 'outputBatches':
  case 'spillCount':
  case 'spilledRows':
  case 'count':
  case 'gauge':
    // Preserve integer representation (exact when relativeAccuracy === 0;
    // approximate buckets carry `relativeAccuracy > 0` on the decoded entry).
    return values[0].toString();
  case 'spilledBytes':
  case 'outputBytes':
  case 'currentMemoryUsage':
  case 'peakMemoryUsage':
  case 'customBytesCount':
    return humanReadableSize(values[0]);
  case 'elapsedCompute':
  case 'time':
    return values[0] > 0n ? humanReadableDuration(values[0]) : 'NOT RECORDED';
  case 'pruningMetrics':
    return formatPruning(values[0], values[1]);
  case 'ratio':
    return formatRatio(values[0], values[1]);
  case 'customMinLatency':
    return values[0] === U64_MAX ? '0ns' : humanReadableDuration(values[0]);
  case 'customMaxLatency':
  case 'customFirstLatency':
    return humanReadableDuration(values[0]);
  case 'customAvgLatency': {
    const denom = values[1] > 0n ? values[1] : 1n;
    return humanReadableDuration(values[0] / denom);
  }
  case 'customMaxGauge':
    return values[0].toString();
  default:
    return values[0].toString();
  }
}

/**
 * Unpacks and decompresses a node's `MetricColumn[]` into sorted per-task entries.
 */
export function undumpMetrics(columns: MetricColumn[]): DecodedMetricEntry[] {
  const entries: DecodedMetricEntry[] = [];
  for (const col of columns) {
    if (!col.metric || !col.metric.value.case) continue;
    const kind = col.metric.value.case;
    const width = metricWidth(kind);
    if (!Number.isFinite(col.relativeAccuracy) || col.relativeAccuracy < 0 || col.relativeAccuracy >= 1) {
      throw new Error(`Plan dump has a metric column with an invalid relative accuracy: ${col.relativeAccuracy}`);
    }
    if (col.values.length !== col.tasks.length * width) {
      throw new Error(
        `Plan dump has a metric column with ${col.values.length} values for ${col.tasks.length} tasks (expected width ${width})`
      );
    }
    const name = metricName(col.metric.value);
    const sortKey = displaySortKey(kind, name);
    for (let i = 0; i < col.tasks.length; i++) {
      const task = col.tasks[i];
      const vals: bigint[] = [];
      for (let w = 0; w < width; w++) {
        vals.push(decompressMetricValue(col.values[i * width + w], col.relativeAccuracy));
      }
      entries.push({
        name,
        kind,
        task,
        values: vals,
        formattedValue: formatMetricValue(kind, vals),
        relativeAccuracy: col.relativeAccuracy,
        sortKey,
      });
    }
  }
  entries.sort((a, b) => a.sortKey - b.sortKey || (a.name < b.name ? -1 : a.name > b.name ? 1 : a.task - b.task));
  return entries;
}

/**
 * Formats decoded metrics as DataFusion's `name=value` (scalar) or `name={0:v0, 1:v1}` (per-task).
 */
export function formatMetricEntries(entries: DecodedMetricEntry[], perTask: boolean): string {
  if (entries.length === 0) return '';
  const groups: Array<{ name: string; items: string[] }> = [];
  for (const entry of entries) {
    const item = perTask ? `${entry.task}:${entry.formattedValue}` : entry.formattedValue;
    const last = groups[groups.length - 1];
    if (last && last.name === entry.name) {
      last.items.push(item);
    } else {
      groups.push({ name: entry.name, items: [item] });
    }
  }
  return groups
    .map((g) => (perTask ? `${g.name}={${g.items.join(', ')}}` : `${g.name}=${g.items.join(', ')}`))
    .join(', ');
}
