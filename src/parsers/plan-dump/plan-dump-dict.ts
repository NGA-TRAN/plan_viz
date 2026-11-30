/**
 * Exposes the upstream Zstandard dictionary for DataFusion Distributed plan dumps (dictID 32769).
 * Source: datafusion-contrib/datafusion-distributed@2525d9ab35939f2d7e4bb330cb913f8c0ddc9133
 *   datafusion/distributed/src/metrics/plan_dump/plan_dump.zdict
 */

import planDumpDict from './plan_dump.zdict';

/** Returns the Zstandard dictionary bytes used by DataFusion Distributed plan dumps. */
export function getPlanDumpDictionaryBytes(): Uint8Array {
  return planDumpDict;
}
