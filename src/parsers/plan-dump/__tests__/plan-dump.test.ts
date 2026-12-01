import { create } from '@bufbuild/protobuf';
import {
  decodePlanDumpToText,
  initPlanDumpDecoder,
  isPlanDump,
} from '../../../plan-dump';
import {
  decodePlanDump,
  formatPlanDumpAsAscii,
} from '../index';
import { decodeBase64 } from '../base64';
import { getPlanDumpDictionaryBytes } from '../plan-dump-dict';
import {
  AvgLatencySchema,
  CurrentMemoryUsageSchema,
  ElapsedComputeSchema,
  MaxGaugeSchema,
  MetricColumn,
  MetricColumnSchema,
  MetricSchema,
  MinLatencySchema,
  NamedPruningMetricsSchema,
  NamedRatioSchema,
  OutputRowsSchema,
  StartTimestampSchema,
} from '../generated/metrics_pb';
import {
  decompressMetricValue,
  humanReadableCount,
  humanReadableDuration,
  humanReadableSize,
  undumpMetrics,
} from '../metrics';
import { PlanDocumentParser, planSections } from '../../plan-document.parser';
import { convertPlanToExcalidraw } from '../../../index';
import { analyzePlan, convertPlanView, inspectPlan } from '../../../services/plan-view.service';
import { originalSpans } from '../../../inspection/capture';
import { PlanViewError } from '../../../inspection/errors';

/**
 * Deterministic plan dumps compressed with `zstd -6 -D plan_dump.zdict` (dictID 32769)
 * and verified against `datafusion-distributed`'s `dfd plan` CLI.
 */
const SINGLE_NODE_DUMP =
  'KLUv/QZYAYCtAwAzAwvf8zvZz6+fc/1RbL8xaStgVWAU/SFzGs+rCmteHATR59O8R5mFKXXsZH6tAxnwMFRJEZ8+JqKOo9xbAIzwFkIoXoQrXDMPXlKyv1oHcDsKddqw4cwLkGYIl2S2pBxRAa4YbMFE4BHrRw7y5TJotKogywxrMn00';

const DISTRIBUTED_DUMP =
  'KLUv/QZYAYDVBwBzxhbf8zvZnnkH78HufL1nZmCnDpWvudow8utrahPMZnK7Dxy7vpIsGNsl7/vOOovJU8vVgIqf+KXgr1c7mtM6aDyvKqx5MadLGOwdRd8uyed6S4XnG/7SoDmNI68DN/zFVAaErF+OvDum8dQtA9IvfFnfUvVBgT61b1CW48TWYybJnXCKGDMKOm2eKJPGsxSWiBscCgFmaKZUiZ3+G9r4MsJaiRoAzIcD+ZXFlwkMEXm0LlqVm447teF7wjKozzyADjGHnkIHattO8SGCRuXFl1f/l6+/Uf/BfRzNpJjm5mFhNUuZycuLxFmMqtdOgl1QQQsJkkl6wnEKMmDT4w==';

const EMPTY_PLAN_DUMP = 'KLUv/QZYAYARAAAIAFTzaSk=';

describe('plan-dump base64 and detection', () => {
  it('detects base64-encoded zstd plan dumps and ignores plain text plans', () => {
    expect(isPlanDump(SINGLE_NODE_DUMP)).toBe(true);
    expect(isPlanDump(`  ${DISTRIBUTED_DUMP}\n`)).toBe(true);
    expect(isPlanDump('ProjectionExec: expr=[a@0 as a]')).toBe(false);
    expect(isPlanDump('┌───── DistributedExec\n│ EmptyExec\n└────')).toBe(false);
    expect(isPlanDump('KLUv/')).toBe(false);
    expect(isPlanDump('KLUv/not!valid!base64')).toBe(false);
  });

  it('decodes base64 with whitespace and padding and rejects malformed base64', () => {
    expect(Buffer.from(decodeBase64('SGVs\nbG8=')).toString('utf8')).toBe('Hello');
    expect(Buffer.from(decodeBase64('SGk=')).toString('utf8')).toBe('Hi');
    expect(Buffer.from(decodeBase64('YQ==')).toString('utf8')).toBe('a');
    expect(() => decodeBase64('   ')).toThrow('Plan dump is empty');
    expect(() => decodeBase64('a')).toThrow('Plan dump is not valid base64');
    expect(() => decodeBase64('!abc')).toThrow('Plan dump is not valid base64');
    expect(() => decodeBase64('ab!c')).toThrow('Plan dump is not valid base64');
  });
});

describe('plan-dump zstd dictionary', () => {
  it('loads the upstream plan_dump.zdict dictionary (dictID 32769)', () => {
    const dict = getPlanDumpDictionaryBytes();
    const view = new DataView(dict.buffer, dict.byteOffset, dict.byteLength);
    expect(view.getUint32(0, true)).toBe(0xec30a437);
    expect(view.getUint32(4, true)).toBe(32769);
    expect(dict.length).toBe(131072);
  });
});

describe('plan-dump metrics decompression and formatting', () => {
  it('decompresses DDSketch logarithmic buckets matching sketches-ddsketch', () => {
    expect(decompressMetricValue(0n, 0.05)).toBe(0n);
    expect(decompressMetricValue(12345n, 0)).toBe(12345n);
    // Matches `dumped_metrics_keep_their_relative_accuracy` in datafusion-distributed:
    // 103 rows at 0.1 relative accuracy compresses to bucket 25 -> decompresses to 111.
    const gammaLn = Math.log1p((2 * 0.1) / (1 - 0.1));
    const bucket = BigInt(Math.ceil(Math.log(103) / gammaLn) + 1);
    expect(decompressMetricValue(bucket, 0.1)).toBe(111n);
    // Saturates huge keys to u64::MAX
    expect(decompressMetricValue(1_000_000_000n, 0.05)).toBe(0xffffffffffffffffn);
  });

  it('formats sizes, counts, and durations matching DataFusion', () => {
    expect(humanReadableSize(0n)).toBe('0.0 B');
    expect(humanReadableSize(1024n)).toBe('1024.0 B');
    expect(humanReadableSize(4096n)).toBe('4.0 KB');
    expect(humanReadableSize(4n * 1024n * 1024n)).toBe('4.0 MB');
    expect(humanReadableSize(4n * 1024n * 1024n * 1024n)).toBe('4.0 GB');
    expect(humanReadableSize(4n * 1024n * 1024n * 1024n * 1024n)).toBe('4.0 TB');

    expect(humanReadableCount(999n)).toBe('999');
    expect(humanReadableCount(1532n)).toBe('1.53 K');
    expect(humanReadableCount(123_456_789n)).toBe('123.5 M');
    expect(humanReadableCount(1_532_000_000n)).toBe('1.53 B');
    expect(humanReadableCount(42_000_000_000_000n)).toBe('42.00 T');

    expect(humanReadableDuration(0n)).toBe('0ns');
    expect(humanReadableDuration(999n)).toBe('999ns');
    expect(humanReadableDuration(1234n)).toBe('1.23µs');
    expect(humanReadableDuration(11_295_377n)).toBe('11.30ms');
    expect(humanReadableDuration(1_234_567_890n)).toBe('1.23s');
  });

  it('undumps all supported metric kinds and validates column invariants', () => {
    const col = (value: Parameters<typeof create<typeof MetricSchema>>[1], tasks: number[], values: bigint[], relativeAccuracy = 0): MetricColumn =>
      create(MetricColumnSchema, { metric: create(MetricSchema, value), tasks, values, relativeAccuracy });

    const columns: MetricColumn[] = [
      col({ value: { case: 'outputRows', value: create(OutputRowsSchema) } }, [0], [42n]),
      col({ value: { case: 'elapsedCompute', value: create(ElapsedComputeSchema) } }, [0, 1], [0n, 1_500_000n]),
      col({ value: { case: 'currentMemoryUsage', value: create(CurrentMemoryUsageSchema) } }, [0], [4096n]),
      col({ value: { case: 'pruningMetrics', value: create(NamedPruningMetricsSchema, { name: 'row_groups_pruned_statistics' }) } }, [0], [10n, 20n]),
      col({ value: { case: 'ratio', value: create(NamedRatioSchema, { name: 'cache_hit_ratio' }) } }, [0, 1], [75n, 100n, 0n, 0n]),
      col({ value: { case: 'customMinLatency', value: create(MinLatencySchema, { name: 'min_lat' }) } }, [0, 1], [0xffffffffffffffffn, 2000n]),
      col({ value: { case: 'customAvgLatency', value: create(AvgLatencySchema, { name: 'avg_lat' }) } }, [0], [300_000n, 3n]),
      col({ value: { case: 'customMaxGauge', value: create(MaxGaugeSchema, { name: 'max_g' }) } }, [0], [99n]),
    ];
    const entries = undumpMetrics(columns);
    const byKey = new Map(entries.map((e) => [`${e.name}:${e.task}`, e.formattedValue]));
    expect(byKey.get('output_rows:0')).toBe('42');
    expect(byKey.get('elapsed_compute:0')).toBe('NOT RECORDED');
    expect(byKey.get('elapsed_compute:1')).toBe('1.50ms');
    expect(byKey.get('mem_used:0')).toBe('4.0 KB');
    expect(byKey.get('row_groups_pruned_statistics:0')).toBe('30 total → 20 matched');
    expect(byKey.get('cache_hit_ratio:0')).toBe('75% (75/100)');
    expect(byKey.get('cache_hit_ratio:1')).toBe('N/A');
    expect(byKey.get('min_lat:0')).toBe('0ns');
    expect(byKey.get('min_lat:1')).toBe('2.00µs');
    expect(byKey.get('avg_lat:0')).toBe('100.00µs');
    expect(byKey.get('max_g:0')).toBe('99');

    expect(() => undumpMetrics([
      col({ value: { case: 'outputRows', value: create(OutputRowsSchema) } }, [0], [1n], 1.0),
    ])).toThrow('invalid relative accuracy');
    expect(() => undumpMetrics([
      col({ value: { case: 'pruningMetrics', value: create(NamedPruningMetricsSchema, { name: 'p' }) } }, [0], [1n]),
    ])).toThrow('expected width 2');
    expect(() => undumpMetrics([
      col({ value: { case: 'startTimestamp', value: create(StartTimestampSchema) } }, [0], [1n]),
    ])).toThrow('cannot be part of a plan dump');
  });
});

describe('plan-dump end-to-end loading in plan-viz', () => {
  beforeAll(async () => {
    await initPlanDumpDecoder();
  });

  it('loads and renders a single-node plan dump via ConverterService and PlanViewService', async () => {
    const decoded = await decodePlanDump(SINGLE_NODE_DUMP);
    expect(decoded.stageId).toBe(0);
    expect(decoded.tasks).toBe(1);
    expect(decoded.plan?.display).toContain('ProjectionExec:');

    const ascii = await decodePlanDumpToText(SINGLE_NODE_DUMP);
    expect(ascii).toContain('ProjectionExec: expr=[region@0 as region, count(Int64(1))@1 as cnt], metrics=[output_rows=10, elapsed_compute=519.03µs]');
    expect(ascii).toContain('DataSourceExec: file_groups={3 groups}, projection=[region, amount], file_type=parquet, metrics=[output_rows=1000,');

    const doc = new PlanDocumentParser().parse(SINGLE_NODE_DUMP);
    expect(doc.kind).toBe('single');
    if (doc.kind === 'single') {
      expect(doc.root.operator).toBe('ProjectionExec');
    }

    const scene = convertPlanToExcalidraw(SINGLE_NODE_DUMP);
    expect(scene.elements.length).toBeGreaterThan(0);

    const inspected = await inspectPlan(SINGLE_NODE_DUMP, {
      interpretation: { metricProfile: 'datafusion-7865139' },
    });
    expect(inspected.status).toBe('ready');
    if (inspected.status === 'ready') {
      expect(inspected.input.originalText).toBe(SINGLE_NODE_DUMP);
      expect(inspected.input.sections[0].variants[0].label).toBe('Plan dump');
      const elapsed = inspected.metrics.find((m) => m.name === 'elapsed_compute');
      expect(elapsed?.present).toBe(true);
      expect(elapsed?.comparableCount).toBe(3);

      // Lossy DDSketch metrics preserve approximate-bucket precision and relativeAccuracy;
      // exact metrics (output_rows with relative_accuracy=0) stay exact-token.
      const elapsedObs = inspected.observations.find((o) => o.metric === 'elapsed_compute');
      expect(elapsedObs?.value?.precision).toBe('approximate-bucket');
      expect(elapsedObs?.value?.relativeAccuracy).toBe(0.05);
      expect(elapsedObs?.reasons.some((r) => r.includes('±5% relative accuracy'))).toBe(true);
      const elapsedEv = inspected.evidence.find((e) => e.id === elapsedObs?.evidenceIds[0]);
      expect(elapsedEv?.kind).toBe('estimate');

      const bytesObs = inspected.observations.find((o) => o.metric === 'output_bytes');
      expect(bytesObs?.value?.precision).toBe('approximate-bucket');
      expect(bytesObs?.value?.relativeAccuracy).toBe(0.005);

      const rowsObs = inspected.observations.find((o) => o.metric === 'output_rows');
      expect(rowsObs?.value?.precision).toBe('exact-token');
      expect(rowsObs?.value?.relativeAccuracy).toBeUndefined();
    }

    const view = await convertPlanView(SINGLE_NODE_DUMP, {
      metrics: { display: 'heatmap', metric: 'elapsed_compute', palette: 'spectrum' },
    });
    expect(view.metrics.status).toBe('ready');
    expect(view.scene.elements.length).toBeGreaterThan(scene.elements.length);
  });

  it('loads and renders a distributed multi-stage plan dump with per-task metrics and DistributedLeafExec', async () => {
    const ascii = await decodePlanDumpToText(DISTRIBUTED_DUMP);
    expect(ascii).toContain('┌───── DistributedExec ── plan_bytes_sent=4.0 KB');
    expect(ascii).toContain('┌───── Stage 2 ── tasks=2, partitions=4');
    expect(ascii).toContain('┌───── Stage 1 ── tasks=3, partitions=12 plan_finished_at=');
    expect(ascii).toContain('t0: DataSourceExec: file_groups={3 groups}');
    expect(ascii).toContain('output_rows={0:220}');
    expect(ascii).toContain('output_rows={1:0}');
    expect(ascii).toContain('output_rows={2:112}');

    const doc = new PlanDocumentParser().parse(DISTRIBUTED_DUMP);
    expect(doc.kind).toBe('distributed');
    if (doc.kind === 'distributed') {
      expect(doc.stages.map((s) => s.id)).toEqual(['head', '2', '1']);
      expect(doc.stages.map((s) => s.tasks)).toEqual([1, 2, 3]);
    }

    const scene = convertPlanToExcalidraw(DISTRIBUTED_DUMP);
    expect(scene.elements.length).toBeGreaterThan(0);

    const interpretation = {
      metricProfile: 'datafusion-7865139',
      exportProfile: 'distributed-b32ee66',
      operatorProfile: 'datafusion-physical-7865139',
    };
    const analyzed = await analyzePlan(DISTRIBUTED_DUMP, {
      interpretation,
      metrics: { display: 'heatmap', metric: 'output_rows', palette: 'spectrum' },
      structure: 'explain',
    });
    expect(analyzed.metrics.status).toBe('ready');
    const ranking = analyzed.metrics.cohorts[0].ranking;
    expect(ranking.every((entry) => entry.owner.kind === 'instance')).toBe(true);
    expect(ranking.some((entry) => entry.value.decimal === '0' && entry.color === '#ffffff')).toBe(true);
    expect(ranking[0].color).toBe('#ed8075');

    const view = await convertPlanView(DISTRIBUTED_DUMP, {
      interpretation,
      distributed: { workerDisplay: 'all' },
      metrics: { display: 'heatmap', metric: 'output_rows', palette: 'spectrum' },
    });
    expect(view.metrics.status).toBe('ready');
    expect(view.scene.elements.length).toBeGreaterThan(0);
  });

  it('surfaces contextual errors for malformed or incomplete plan dumps', async () => {
    await expect(decodePlanDump(EMPTY_PLAN_DUMP)).rejects.toThrow('does not contain a root execution plan');
    expect(() => formatPlanDumpAsAscii({ stageId: 0, tasks: 1, partitions: 1, metrics: [] })).toThrow(
      'does not contain a root execution plan'
    );
    expect(() => convertPlanToExcalidraw('KLUv/AAAA')).toThrow();
    await expect(inspectPlan('KLUv/AAAA')).rejects.toBeInstanceOf(PlanViewError);
    await expect(decodePlanDump(SINGLE_NODE_DUMP.slice(0, -8))).rejects.toThrow('truncated or corrupted');
    await expect(initPlanDumpDecoder('/nonexistent/zstd.wasm')).rejects.toThrow('already initialized');
  });

  it('does not reject a valid selected section when another section has a malformed dump', async () => {
    const mixed = '## Good\nEmptyExec\n## Broken\nKLUv/AAAA\n';
    const unselected = await inspectPlan(mixed);
    expect(unselected.status).toBe('selection-required');

    const good = await inspectPlan(mixed, { input: { section: 1 } });
    expect(good.status).toBe('ready');

    await expect(inspectPlan(mixed, { input: { section: 2 } })).rejects.toBeInstanceOf(PlanViewError);
  });

  it('supports plan dumps wrapped in frontmatter or markdown sections and preserves opaque spans', async () => {
    const wrapped = `---\nquery: q1\n---\n## Run 1\n${SINGLE_NODE_DUMP}\n`;
    expect(planSections(wrapped).some((section) => isPlanDump(section.text))).toBe(true);
    const doc = new PlanDocumentParser().parse(wrapped);
    expect(doc.kind).toBe('single');

    const inspected = await inspectPlan(wrapped);
    expect(inspected.status).toBe('ready');

    // Even when a decoded line has the exact same length as the dump, opaque spans map to the full dump.
    const sameLengthVariant = {
      id: 'v1',
      label: 'Plan dump',
      kind: 'physical' as const,
      spans: [{ start: 0, end: 10 }],
      normalizedText: '0123456789',
      sourceMap: [{ normalized: { start: 0, end: 10 }, original: [{ start: 0, end: 10 }], opaque: true }],
    };
    expect(originalSpans(sameLengthVariant, { start: 2, end: 5 })).toEqual([{ start: 0, end: 10 }]);
  });
});
