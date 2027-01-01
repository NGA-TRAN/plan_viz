# API reference

Single-node and distributed plans use the same `plan-viz` package and entry point.
See [installation and basic usage](../README.md#installation), [CLI options](CLI.md),
and [custom renderers](CUSTOM_OPERATORS.md#registering-a-renderer).

For synchronous capability discovery with `getPlanViewCapabilities` and the async
`inspectPlan`, `analyzePlan` and `convertPlanView` interfaces, see
[optional plan views](PLAN_VIEWS.md). Existing
synchronous APIs below keep their default rendering and return shapes.
The [plan_visualizer integration guide](PLAN_VISUALIZER_INTEGRATION.md) provides
the application upgrade sequence, typed examples and acceptance checks.

## `plan-viz/parser` (experimental strict parser)

`parsePhysicalPlanStrict(text: string): StrictParseResult` accepts **one raw,
indented physical tree**, with or without inline metrics. Pass Query Engine's
unannotated `physicalPlan` for scan bindings. Parse `measuredPlan` independently
to inspect observations. Do not combine the strings or infer a binding from an
operator name. The synchronous entry works with CommonJS, ESM imports and browser
bundlers. It needs no rendering, WebCrypto or WASM initialization.

```ts
import { parsePhysicalPlanStrict, type PhysicalPlanNode } from 'plan-viz/parser';

function visit(node: PhysicalPlanNode, path: number[]): void {
  console.log(path, node.operator, node.rawText);
  node.children.forEach((child, i) => visit(child, [...path, i]));
}

const result = parsePhysicalPlanStrict(
  'ProjectionExec: expr=[id@0 as order_id, amount@1 as amount]\n' +
  '  FilterExec: amount@1 >= 30\n' +
  '    DataSourceExec: partitions=2, partition_sizes=[2, 1]'
);
if (result.ok) visit(result.root, []); // scan path: [0, 0]
else console.error(result.diagnostics);
```

- Both outcomes preserve `originalText`. Success has one root and no diagnostics.
  Failure has `root: null` and reports the first error. `ParseDiagnostic` has a
  stable `code`, readable `message`, `span` and optional `relatedSpan` (e.g. the
  first occurrence of a duplicate). Branch on `ok` and `code`, not message text.
- `SourceSpan.line` is 1-based. `start` and `end` are absolute, zero-based UTF-16
  offsets: `originalText.slice(start, end)` reproduces the source. A node spans
  its own full line including indentation and trailing padding, excluding LF or
  CRLF. Field spans cover the complete field without surrounding commas or padding.
- `children` are in printed order, including identical siblings. Only these edges
  contribute to a path. `wrappers` are inline, outermost first. Operator names
  are preserved, including unfamiliar ones. `level` starts at zero.
- `properties` are ordered `{ name, rawValue, span }` entries. An initial positional
  expression or qualifier has `name: null`. Top-level named options are comma
  separated. Nested delimiters, quoted literals, `CASE … END = …` predicates,
  and unbracketed sort keys in `output_ordering` and `RepartitionExec`'s
  `sort_exprs` stay in their values. Repeated option names are rejected.
- On `HashJoinExec` and `SortMergeJoinExec`, `NullsEqual: true` has name
  `NullsEqual` and raw value `true`. The standalone `null_aware` flag (also
  `null_aware(value_keys=N)` on hash joins) is a separate entry with `name: null`
  and the entire flag as `rawValue`. Both forms count as the same flag for
  duplicate detection. A positional entry can therefore follow named options.
- `metrics` is `null` if absent, `[]` for `metrics=[]`, otherwise ordered entries
  with `name`, `labels`, `rawValue` and `span`. Repeated observations are kept;
  units and zeroes are not converted. No metric becomes an operator property.

Use two spaces per level, one operator per nonblank line, and no skipped levels.
Tables, snapshots, dumps and distributed plans are outside this grammar. The
parser checks structural syntax, not operator support, arity, types, expression
semantics, binding or execution order. Values are opaque; consumers must validate
them before use. Do not fall back to the permissive renderer on a strict error.

Inputs over 1,048,576 UTF-16 units, lines over 65,536 units, more than 10,000
operators, levels above 256 or more than 64 inline wrappers on one line return
`LIMIT_EXCEEDED`. These are parser bounds, not execution budgets.

## `plan-viz/plan-dump` (opt-in plan-dump support)

To keep the default `plan-viz` bundle small, support for `datafusion-distributed`
compressed plan dumps (base64 + zstd with `plan_dump.zdict` + protobuf) lives in
the opt-in `plan-viz/plan-dump` entry point. Importing it registers the decoder
with `PlanDocumentParser`, `convertPlanToExcalidraw`, `inspectPlan`,
`analyzePlan`, and `convertPlanView`.

- `isPlanDump(input: string): boolean` — Returns `true` when `input` looks like a
  base64-encoded Zstandard plan dump (`KLUv/...`).
- `initPlanDumpDecoder(wasmPath?: string): Promise<void>` — Initializes the WASM
  zstd decoder once. Required before passing a plan dump to synchronous APIs
  (`convertPlanToExcalidraw`, `PlanDocumentParser.parse`, `decodePlanDumpToTextSync`);
  async APIs (`inspectPlan`, `analyzePlan`, `convertPlanView`, `decodePlanDumpToText`)
  and the CLI call it automatically. In browser IIFE bundles, pass the hosted URL
  of `plan-viz/zstd.wasm`; in ESM bundles, `./zstd.wasm` is resolved relative to
  `import.meta.url` when omitted. In Node.js, an explicit file path is read from
  disk when provided.
- `decodePlanDumpToText(input: string): Promise<string>` — Decodes a plan dump
  to `display_plan_ascii` text with decompressed metrics.
- `decodePlanDumpToTextSync(input: string): string` — Synchronous variant of
  `decodePlanDumpToText` (requires `await initPlanDumpDecoder()` first).

## `convertPlanToExcalidraw(plan: string, config?: ConverterConfig): ExcalidrawData`

Converts a single or distributed physical plan into Excalidraw-compatible JSON. This convenience function returns the scene; use `ConverterService.convertDetailed()` to inspect the selected document and diagnostics.

**Parameters:**

- `plan` - The physical execution plan as a string
- `config` - Optional configuration object (see below)

**Returns:**

- `ExcalidrawData` - Excalidraw-compatible JSON object

**Throws:**

- `Error` - If the input is empty, the section selection is missing/invalid, parsing fails, or a complete distributed graph violates its contracts

**Configuration Options:**

```typescript
interface ConverterConfig {
  input?: { section?: number }; // 1-based snapshot section
  distributed?: { workerDisplay?: 'representative' | 'all' };
  parser?: {
    indentationSize?: number;      // Default: 2
    extractProperties?: boolean;    // Default: true
  };
  generator?: {
    nodeWidth?: number;               // Default: 200
    nodeHeight?: number;              // Default: 80
    verticalSpacing?: number;         // Default: 100
    horizontalSpacing?: number;       // Default: 50
    fontSize?: number;                // Default: 16; base for derived font sizes
    operatorFontSize?: number;        // Default: 20 (for operator name)
    detailsFontSize?: number;         // Default: 14 (for properties/details)
    nodeColor?: string;               // Default: '#1e1e1e'
    arrowColor?: string;              // Default: '#1e1e1e'
    customGenerators?: Array<{
      operator: string;
      generator: NodeGeneratorStrategy;
    }>;
  };
}
```

**Example:**

```typescript
import { convertPlanToExcalidraw } from 'plan-viz';

const plan = `
ProjectionExec: expr=[id@0 as id, name@1 as name]
  FilterExec: age@2 > 18
    DataSourceExec: file_groups={1 groups: [[data.parquet]]}, projection=[id, name, age], file_type=parquet
`;

const result = convertPlanToExcalidraw(plan, {
  generator: {
    nodeWidth: 250,
    nodeHeight: 100,
    nodeColor: '#64748b',
  },
});
```

## Detailed conversion and parsing

```typescript
import { ConverterService, PlanDocumentParser } from 'plan-viz';

const result = new ConverterService({
  distributed: { workerDisplay: 'all' },
}).convertDetailed(executionPlan);

// result.scene: ExcalidrawData
// result.document.kind: 'single' | 'distributed' | 'recorded'
// result.diagnostics: Array<{ code: string; message: string; node?: string }>

const document = new PlanDocumentParser().parse(executionPlan);
```

`convertDetailed()` exposes incomplete topology, unknown counts, and unresolved
routing for distributed/recorded documents. Single-tree conversions currently
return an empty diagnostics list. `ConverterService.convert()` returns only the
scene, like `convertPlanToExcalidraw()`.

`PlanDocumentParser.parse(text, section?)` accepts the same 1-based section
selection. `ExecutionPlanParser.parse()` and `ExcalidrawGenerator.generate()`
remain available for a single operator tree.

Dimensions and fonts are layout defaults; specialized renderers and label fitting
may increase box sizes or use operator-specific settings.

## Input formats

Pass a physical operator tree, a boxed distributed plan, or saved EXPLAIN output.
SQL alongside a physical plan is allowed; plan-viz reads the saved plan and does
not execute SQL. Supported physical EXPLAIN table row labels are `physical_plan`,
`Plan with Metrics`, and `Plan with Full Metrics`. Use two spaces per tree level
unless configuring a different `parser.indentationSize`.

Files containing multiple snapshot sections require `input.section` (1-based).
See [distributed plans](DISTRIBUTED_PLANS.md) for routing and incomplete views.
