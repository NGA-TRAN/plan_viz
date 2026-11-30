/**
 * Exposes the upstream Zstandard dictionary for DataFusion Distributed plan dumps (dictID 32769).
 * Source: datafusion-contrib/datafusion-distributed
 *   datafusion/distributed/src/metrics/plan_dump/plan_dump.zdict
 */

import planDumpDict from './plan_dump.zdict';

/** Returns the Zstandard dictionary bytes used by DataFusion Distributed plan dumps. */
export function getPlanDumpDictionaryBytes(): Uint8Array {
  return planDumpDict;
}
