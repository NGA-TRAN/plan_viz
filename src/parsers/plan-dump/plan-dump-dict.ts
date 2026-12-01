/**
 * Lazily decodes the upstream Zstandard dictionary for DataFusion Distributed plan dumps (dictID 32769).
 * Source: datafusion-contrib/datafusion-distributed@2525d9ab35939f2d7e4bb330cb913f8c0ddc9133
 *   datafusion/distributed/src/metrics/plan_dump/plan_dump.zdict
 */

import { decodeBase64 } from './base64';
import { PLAN_DUMP_ZDICT_BASE64 } from './generated/plan_dump_dict';

let cachedBytes: Uint8Array | null = null;

/** Returns the Zstandard dictionary bytes used by DataFusion Distributed plan dumps. */
export function getPlanDumpDictionaryBytes(): Uint8Array {
  if (!cachedBytes) {
    cachedBytes = decodeBase64(PLAN_DUMP_ZDICT_BASE64);
  }
  return cachedBytes;
}
