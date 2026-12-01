/**
 * Opt-in entry point (`plan-viz/plan-dump`) for loading DataFusion Distributed
 * base64 + zstd + protobuf plan dumps.
 *
 * Importing this module registers the plan-dump decoder with `PlanDocumentParser`,
 * `convertPlanToExcalidraw`, `inspectPlan`, `analyzePlan`, and `convertPlanView`.
 */

import {
  decodePlanDumpToResult,
  decodePlanDumpToResultSync,
  decodePlanDumpToText,
  decodePlanDumpToTextSync,
  initPlanDumpDecoder,
  isPlanDump,
} from './parsers/plan-dump';
import { registerPlanDumpDecoder } from './parsers/plan-dump-registry';

registerPlanDumpDecoder({
  decode: decodePlanDumpToResult,
  decodeSync: decodePlanDumpToResultSync,
});

export {
  isPlanDump,
  initPlanDumpDecoder,
  decodePlanDumpToText,
  decodePlanDumpToTextSync,
};
