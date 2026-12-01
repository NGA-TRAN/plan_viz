/**
 * Zero-dependency registry bridging `plan-viz`'s default entry point and the
 * opt-in `plan-viz/plan-dump` decoder so consumers who never load plan dumps
 * do not pay for the zstd WASM decoder, protobuf runtime, or 128 KB dictionary.
 */

/** Base64 prefix of the 4-byte Zstandard frame magic `28 B5 2F FD`. */
export const ZSTD_MAGIC_B64_PREFIX = 'KLUv/';

/**
 * Strips ASCII whitespace and checks whether the string is a base64-encoded
 * Zstandard frame (as produced by `datafusion_distributed::generate_plan_dump`).
 */
export function isPlanDump(input: string): boolean {
  const compact = input.replace(/\s+/g, '');
  if (compact.length < 8 || !compact.startsWith(ZSTD_MAGIC_B64_PREFIX)) {
    return false;
  }
  return /^[A-Za-z0-9+/]+=*$/.test(compact);
}

export interface DecodedPlanDumpTextResult {
  text: string;
  /** Maps 0-based line index in `text` -> metric name -> relative accuracy (> 0). */
  metricAccuracyByLine: ReadonlyMap<number, ReadonlyMap<string, number>>;
}

export interface RegisteredPlanDumpDecoder {
  decode(input: string): Promise<DecodedPlanDumpTextResult>;
  decodeSync(input: string): DecodedPlanDumpTextResult;
}

let registeredDecoder: RegisteredPlanDumpDecoder | null = null;

export function registerPlanDumpDecoder(decoder: RegisteredPlanDumpDecoder): void {
  registeredDecoder = decoder;
}

export function getRegisteredPlanDumpDecoder(): RegisteredPlanDumpDecoder {
  if (!registeredDecoder) {
    throw new Error(
      'Plan dump support is opt-in: import "plan-viz/plan-dump" and await initPlanDumpDecoder() before loading plan dumps.'
    );
  }
  return registeredDecoder;
}
