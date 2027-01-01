# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed
- Accept DataFusion join null-handling annotations, multi-key `RepartitionExec` orderings and `CASE … END = …` predicates in `parsePhysicalPlanStrict`. Keep exact field spans and reject repeated flags. No change to the legacy parser or diagrams.

## [0.1.36] - 2027-01-01

### Added
- Add experimental `parsePhysicalPlanStrict(text)` through `plan-viz/parser` for raw single-node plans. Preserve ordered child paths, source spans, wrappers and separate metrics, or return diagnostics without a partial tree. Existing parsing and rendering defaults are unchanged.

### Security
- Update transitive development dependencies for linting, test file matching and Excalidraw verification. Keep the Node 20-compatible KaTeX CLI dependency and leave the library's runtime dependencies unchanged.

## [0.1.35] - 2026-12-21

### Fixed
- Draw `DataSourceExec` streams from `output_partitions=N` or an in-memory source's `partitions=N`. Filters, partial aggregates and CollectLeft probes now retain the printed width, including empty partitions. File groups and explicit `output_partitioning` remain supported. Large counts no longer overflow the unary arrow layout before it draws the ellipsis.
- Omit `file groups: unknown` from in-memory scans in single-node and distributed diagrams. Keep the partition count and any printed batch counts.

## [0.1.34] - 2026-12-16

### Fixed
- Accept bracket-qualified operator names such as `ExampleExec[custom]: metrics=[output_rows=10]` in single-tree metric views. Labels and heatmaps preserve the printed name and reported metrics. Each qualifier must contain non-whitespace text. Default drawings are unchanged.

## [0.1.33] - 2026-12-02

### Added
- Draw DataFusion 56's `AsOfJoinExec` as a two-input join with its `on=` and `match=` details instead of a generic box. Its single right partition is collected once and shared, so output streams and order follow the left input: `projection=` names the output columns and keeps the left sort prefix it retains, and partition analysis takes the left input's count.
- Draw DataFusion 56's in-memory `MemDeleteExec` and `MemUpdateExec`, and DataFusion 55's `DmlResultExec: rows_affected=N`, as single-partition leaves with one `count` output stream instead of generic boxes. Each `set=` assignment and `predicate=` conjunct gets its own line without column indices, a statement without a predicate states `all rows (no predicate)`, and the box widens to fit its lines, up to 520 px, wrapping longer ones instead of dropping text.
- Draw DataFusion 56's materialized CTEs, `MaterializedCteExec` and `MaterializedCteScanExec`, instead of generic boxes. The producer places its CTE body on the left, ending at a `buffer` ellipse inside the box because the body runs once into a shared buffer, and its continuation on the right; its output streams, columns and order are the continuation's. Scans are leaves with a one-line title, `name=` and any printed `projection=`; because EXPLAIN never prints their partition count, they draw one arrow and state `partitions: unknown` unless consumer metadata sets the count. Partition analysis follows the same rules. Raw metrics leave both boxes and stay available in metric views.

### Fixed
- Label `SortMergeJoinExec` output with the columns of its embedded `projection=[..]`, which DataFusion 56 can print, instead of the columns of both inputs, as `NestedLoopJoinExec` and `SymmetricHashJoinExec` already do. Joins without a projection are unchanged.
- Draw DataFusion's printed `PiecewiseMergeJoin: operator=.., join_type=.., on=(..)` with the piecewise merge join renderer instead of a generic box. For it and the earlier `PiecewiseMergeJoinExec` input, output streams follow the streamed (second) child, and only `RightSemi`, `RightAnti` and `RightMark` joins keep that child's order, as in DataFusion 56. Other join types no longer claim an order on the join key.
- Count, label and order DataFusion's range partitioning, `Range([ordering], [split points], N)`, which DataFusion 56 can extend with `, max M`. A `RepartitionExec` draws N output streams instead of its input's count, under a short `Range([keys], N)` label like Hash, and keeps its input order only with `preserve_order` or a single input partition. Sources that declare `output_partitioning=Range(..)`, as DataFusion 56 prints for file-partitioned tables, show `output: Range, N partitions` like other declared schemes, and partition analysis counts both.

## [0.1.32] - 2026-12-02

### Fixed
- Name the metric labels that separate comparison cohorts, for example `output_rows{partition=0} / operator / assumed-profile`, so cohorts that differ only in a label such as `partition` no longer share one label in the metrics panel and `inspectPlan()` results. Cohort IDs and membership are unchanged.
- Read DataFusion 56's `group_clustering_mode` on `AggregateExec`. `Full` restores the "AggregateExec - Pipeline" label that `ordering_mode=Sorted` receives, and `Partial([..])` marks only the printed group keys as ordered, like `PartiallySorted`. Both show the printed mode as a detail line; DataFusion 55 drawings are unchanged.
- Reject `datafusion-distributed` `dfd plan` display text (its tree of stages with `stage_*` totals, `--stage N` and `--totals` output) with an error naming the first display line, instead of failing on a metric line or drawing only the first line as a single box. Convert the encoded plan dump instead.

## [0.1.31] - 2026-12-01

### Added
- Add opt-in `plan-viz/plan-dump` entry point for loading `datafusion-distributed` plan dumps (base64 + zstd with `plan_dump.zdict` + protobuf `StageDump` with DDSketch-compressed metrics) across the CLI, `convertPlanToExcalidraw`, `PlanDocumentParser`, and optional plan-view APIs (`inspectPlan`, `analyzePlan`, `convertPlanView`), without increasing the default `plan-viz` bundle size.
- Export `isPlanDump`, `initPlanDumpDecoder`, `decodePlanDumpToText`, and `decodePlanDumpToTextSync` from `plan-viz/plan-dump`; TypeScript projects using `node10` module resolution resolve its declarations through `typesVersions`.
- Preserve `relativeAccuracy` on lossy plan-dump metrics via `NormalizedValue.precision = 'approximate-bucket'`, `RawField.relativeAccuracy`, and `estimate` evidence records.
- Accept braced elided `file_groups={N groups}` metadata (without file lists) in partition analysis so source partition counts are preserved for plan dumps.

## [0.1.30] - 2026-11-12

### Added
- Add the optional Spectrum heatmap palette with six positive-color anchors, a separate white zero swatch, and discoverable gradient metadata for API consumers.

### Changed
- Use white for exact-zero Blue and Purple heatmap values and legends while preserving their positive gradients, the default Orange palette, and linear scaling.

### Fixed
- Read whitespace-separated bracketed properties and bracketed integer partition counts, preventing false gather conflicts when a custom operator declares fewer output partitions than its child.

## [0.1.29] - 2026-11-11

### Added
- Add optional CLI/API metric labels and Orange/Blue/Purple heatmaps with exact numeric ranking, explicit missing values, qualified producer profiles, task ownership, and separate query details.
- Use white for exact-zero Orange heatmap values and matching legend stops, preserving the positive-value gradient.
- Add physical-plan structural explanations for waiting, retained state, decomposition and layout, with evidence and explicit unknowns.
- Add input/variant inspection, JSON analysis reports and final render references while preserving the existing default drawing and synchronous conversion APIs.
- Exercise the existing SQL corpus through the optional API; add synthetic optional-view fixtures, local example discovery and Excalidraw editing checks.
- Include the plan-view API guide, plan_visualizer integration instructions and changelog in the npm package.
- Use neutral custom-operator examples and interpret declared query metrics independently of vendor-specific wrapper names.
- Package reusable synthetic single-node and distributed metric samples with app guidance, task-map measurements, and zero versus missing values.
- Verify packed APIs, declarations, sample conversions and browser bundling in CI before publishing.

### Fixed
- Rank equivalent duplicate metric values once while retaining their evidence and precision qualifications.
- Preserve operator source spans and metric ownership when copied plan text contains punctuation removed by the legacy parser.

## [0.1.28] - 2026-11-09

### Fixed
- Classify annotated upstream planner sketches and stage-header assertions separately from complete plans in corpus reviews. Extract known task/file routing trailers while preserving original evidence and real conversion failures.
- Fit three-line SortExec/TopK details inside their node boxes while preserving distributed layout. Detect multiline text overflow in corpus checks using rendered line height.

### Added
- Add source-derived compatibility regressions for fetched distribution operators, sorted shuffles, empty task inputs, and task-specific scan/file counts, without changing default rendering.
- Compare all nine upstream-review inputs against matching expected Excalidraw drawings, with automatic discovery and input/output pairing checks alongside the semantic assertions.
- Strengthen regression coverage for distributed task assignments, Interleave ordering and arrow bindings, including five representative plans with matching expected Excalidraw drawings.

## [0.1.27] - 2026-10-28

### Fixed
- Infer custom-operator partition counts consistently in single-node and distributed plans, preferring explicit metadata and otherwise inheriting a child's count or the shared count of equally partitioned children.
- Preserve child stream multiplicity through generic wrappers, including counts supplied by custom renderers, empty streams, and compacted partition arrows.

### Added
- Add invented custom-operator regression cases and a simplified partitioned-join Excalidraw fixture with four streams through every custom wrapper.

## [0.1.26] - 2026-10-01

### Changed
- Lead the README with single-node, distributed, and unfamiliar-operator examples; consolidate installation and move detailed API, CLI, routing, customization, and corpus-review guidance into dedicated guides.
- Illustrate distributed plans with the dynamic-filter range-join test and its diagram; link to the fixture and editable expected drawing, and retain the annotated reading guide in a collapsible README section.

## [0.1.25] - 2026-09-30

### Added
- Audit and document all current upstream Distributed DataFusion execution operators; add broadcast, two-phase shuffle, sampler, public source contracts, and legacy partition-isolation support.
- Render grouped network gathers with contiguous producer routing, assigned-stream counts, and explicit empty padding.
- Convert distributed physical plans into stage/task diagrams with per-operator partition counts and bundled network connections.
- Preserve DistributedLeafExec task variants and DistributedUnionExec child assignments, including child-local routing and padded capacity.
- Add explicit snapshot section selection, an all-workers view, structured conversion diagnostics, and partial worker-recording views.
- Add invented distributed fixtures and reproducible upstream/connector corpus galleries with Excalidraw exports and label checks.

### Changed
- Refresh README, API/CLI usage, architecture, fixture guidance, and contribution/release documentation for distributed plan support.

### Fixed
- Preserve standalone sampler child stream multiplicity and topology when source metadata is omitted.
- Draw stream multiplicity for operators with inferred counts and recognize direct shuffles beneath partial reduction.
- Recover custom-operator partition counts from printed repartition inputs and network-gather capacity, propagating through known preserving operators.
- Exclude compiled tests and test helpers from production builds and npm packages.
- Preserve empty file-group partitions and show their labeled inputs for standard and structurally inferred source operators.
- Show omission markers between compacted partitioned-join hash tables and both sets of input streams.
- Use a transparent background and standard border for DistributedUnionExec.
- Bind distributed network arrows to the exact receiving network operator, including multiple boundaries within one task.

## [0.1.24] - 2026-09-28

### Added
- Recognize unfamiliar file-source, aggregate, repartition, and hash-join operators from their properties and child counts while retaining their original labels and custom-generator precedence.
- Render inline wrappers as grouped header panels above the inner operator, including nested wrappers.
- Add synthetic operator fixtures and an external snapshot-corpus audit with explicit single-node scope.

### Fixed
- Replace the red unimplemented fallback with neutral property summaries and separated child subtrees.
- Keep single-input operator boxes on the same vertical centerline, independent of file glyphs and column labels.
- Fit long labels and pack complete subtrees; compact large file-group and hash-table layouts while retaining logical partition counts.
- Preserve quoted delimiters, nested expressions, aliases, and column names starting with `@`; display partial aggregate ordering.
- Use explicit source output partitioning when present, and reject unsupported distributed/stage input instead of drawing a partial plan.

## [0.1.23] - 2026-09-22

### Fixed
- Complete text bindings for all operator labels (including aliases, fallback and custom generators), file labels, and DynamicFilter ellipses so Excalidraw PNG exports retain their text ([#64](https://github.com/NGA-TRAN/plan_viz/issues/64)).

## [0.1.22] - 2026-09-15

### Fixed
- Arrow bindings use Excalidraw's `focus` + `gap >= 1` (and a per-edge `fixedPoint`) so dragging a box keeps each arrow on its outline instead of snapping ends to the box center or collapsing many arrows onto one
- Rebind arrows after a unary parent grows to a wider child, so the rightmost of 4 arrows stays on the box instead of being stored as past the old right edge
- Element `index` keys stay 4 characters (`c000`…) so Excalidraw does not throw `invalid order key: c0g10` on large plans

## [0.1.21] - 2026-09-15

### Fixed
- Node box, title, in-box details, hash tables, and DynamicFilter share an Excalidraw group so they drag together; arrows stay bound and stretch; column labels on those arrows join the child node's group

## [0.1.20] - 2026-09-15

### Fixed
- `DataSourceExec` uses the declared `N groups` count when DataFusion truncates the file list, and shows `2 + … + 2` arrows

## [0.1.19] - 2026-09-15

### Added
- **Wave D operators**: `ExplainExec`, `StreamingTableExec`, `RecursiveQueryExec`, `WorkTableExec`, `BufferExec`, `CooperativeExec`, `ScalarSubqueryExec`, and `DataSinkExec` / `FileSinkExec`
- TPC-H Q11 (`ScalarSubqueryExec` over Partitioned HashJoin + TopK) and DataFusion `cte.slt` recursive join (`RecursiveQueryExec` + `WorkTableExec`) fixtures
- DataFusion `subquery.slt` (`subqueries=2` and nested `ScalarSubqueryExec`) and `window.slt` (`StreamingTableExec` + stacked `BoundedWindowAggExec`) fixtures

### Fixed
- `ScalarSubqueryExec` children are packed by full subtree width so wide inputs (e.g. TPC-H Q11 HashJoins) do not overlap
- EXPLAIN table parser no longer stops at continuation lines whose expressions contain `+`

## [0.1.18] - 2026-09-15

### Added
- TPC-H Q3 / Q5 / Q9 / Q21 physical-plan fixtures from Apache DataFusion (multi-join Partitioned HashJoin, TopK, LeftSemi / LeftAnti)

### Fixed
- Unary parents above a wider child (Partitioned / Symmetric HashJoin) grow to that child's width so partition arrows stay on the box
- Two-input join incoming column labels sit left of the left-input arrows and right of the right-input arrows, offset off the stroke

## [0.1.17] - 2026-09-14

### Added
- **Partitioned HashJoinExec**: one orange hash table per partition pair (`mode=Partitioned`), distinct from CollectLeft’s single table
- **Wave C operators**: `AnalyzeExec`, `EmptyExec` (empty leaf, one tree edge), `PlaceholderRowExec` (one dummy row), and `LazyMemoryExec` / `ValuesExec` (in-memory partitions)
- **Wave B operators**: `SymmetricHashJoinExec` (two orange hash tables), `PiecewiseMergeJoinExec` (range merge, no hash table), and `InterleaveExec` (keeps one child's partition count, unlike Union)
- **Wave A operators**: `WindowAggExec`, `BoundedWindowAggExec`, `NestedLoopJoinExec`, and `UnnestExec` with unit tests and golden integration fixtures
- `WindowAggExec` fixture on already-sorted `DataSourceExec` (no `SortExec`)
- Teal shared `Buffer` glyph on `NestedLoopJoinExec` (distinct from orange `HashTable`)

## [0.1.16] - 2026-07-25

### Fixed
- CI publish job: pin global npm to `11.x` instead of `latest` (npm 12 drops Node 20 support)

## [0.1.15] - 2026-07-25

### Added
- **Custom node generators**: register custom `NodeGeneratorStrategy` implementations via converter config to render extension operators or override built-in renderers
- EXPLAIN ANALYZE / Plan with Metrics integration coverage and parser documentation for supported EXPLAIN row labels

### Fixed
- Parser handling for standard DataFusion EXPLAIN variants, including nested-paren qualifier handling

## [0.1.14] - 2025-12-26

### Changed
- Added npm version verification steps before and after installing latest npm in CI/CD workflow
- Added step to install latest npm before publishing to ensure compatibility with latest npm features

## [0.1.13] - 2025-12-26

### Changed
- Simplified npm publish command in CI/CD workflow
- Removed `packages: write` permission from workflow (not required for npm publishing)
- Removed `--provenance` flag from npm publish command

## [0.1.12] - 2025-12-26

### Changed
- Updated GitHub Actions workflow permissions for npm publishing
- Added explicit permissions (contents: read, packages: write, id-token: write) to workflow for better security and reliability

## [0.1.11] - 2025-12-26

### Fixed
- Fixed npm publishing authentication in CI/CD workflow for packages with 2FA enabled
- Configured `NODE_AUTH_TOKEN` in setup-node step to properly authenticate npm registry
- Added `--access public` flag to npm publish command for explicit package visibility

### Improved
- Improved test coverage for CrossJoinExec generator from 60.97% to 95.12% branch coverage
- Added comprehensive tests for error handling, column grouping logic, and variable spacing calculation
- Enhanced test suite with 18 additional test cases covering edge cases and branch conditions

## [0.1.10] - 2025-12-26

### Added
- **CrossJoinExec** operator support:
  - Visualizes cross join operations with multiple input groups
  - Supports variable spacing for better layout of large cross joins
  - Handles cross joins with 5x5 and 10x10 input groups
  - Comprehensive test coverage with unit and integration tests
  - Updated MISSING_OPERATORS.md to mark CrossJoinExec as implemented

## [0.1.9] - 2025-12-06

### Fixed
- Fixed CLI `--version` command to dynamically read version from `package.json` instead of hardcoded value
- CLI version now automatically syncs with `package.json` version

## [0.1.8] - 2025-11-28

### Added
- **GlobalLimitExec** & **LocalLimitExec** operator support:
  - Visualizes global and local limit operations
  - Displays skip and fetch properties (e.g., "skip=0, fetch=2")
  - GlobalLimitExec validates exactly 1 input arrow (throws error if multiple inputs)
  - GlobalLimitExec always produces 1 output arrow
  - Preserves input/output columns and sort order from child nodes
  - Comprehensive test coverage with unit and integration tests

## [0.1.7] - 2025-11-28

### Added
- Comprehensive test suite for refactored utility classes:
  - `IdGenerator` tests (100% coverage)
  - `TextMeasurement` tests (100% coverage)
  - `PropertyParser` tests (93.5% coverage)
  - `ArrowPositionCalculator` tests (91.48% coverage)
  - `GeometryUtils` tests (100% coverage)
  - `LayoutCalculator` tests (100% coverage)
  - `ElementFactory` tests (100% coverage)
  - `ColumnLabelRenderer` tests (98.33% coverage)
  - `DetailTextBuilder` tests (100% coverage)
  - `NodeGeneratorRegistry` tests (100% coverage)
- Refactoring infrastructure for improved code organization:
  - Constants module for centralized configuration values
  - Element factory for consistent element creation
  - Property parser utility for extracting node properties
  - Arrow position calculator for layout calculations
  - Column label renderer for consistent label formatting
  - Geometry utilities for geometric calculations
  - Layout calculator for node positioning
  - ID generator for unique element IDs
  - Text measurement utility for text width estimation
  - Detail text builder for multi-line text creation
  - Node generator strategy interface and registry pattern
- 13 specialized node generators extracted from monolithic class:
  - `DataSourceNodeGenerator` - Handles file groups, ellipses, DynamicFilter visualization
  - `FilterNodeGenerator` - Handles filter predicates and projections
  - `CoalesceBatchesNodeGenerator` - Handles batch coalescing
  - `CoalescePartitionsNodeGenerator` - Handles partition coalescing
  - `RepartitionNodeGenerator` - Handles repartitioning with preserve_order and sort_exprs
  - `AggregateNodeGenerator` - Handles aggregation modes, grouping, ordering, date_bin functions
  - `ProjectionNodeGenerator` - Handles projection expressions and aliases
  - `SortNodeGenerator` - Handles sorting with preserve_partitioning
  - `SortPreservingMergeNodeGenerator` - Handles sort-preserving merge operations
  - `HashJoinNodeGenerator` - Handles hash joins with hash table visualization
  - `SortMergeJoinNodeGenerator` - Handles sort-merge joins with partition validation
  - `UnionNodeGenerator` - Handles union operations with multiple children
  - `DefaultNodeGenerator` - Fallback for unimplemented operators

### Changed
- **Major Refactoring**: `ExcalidrawGenerator` reduced from 6071 lines to 176 lines (97.1% reduction)
- Refactored `ExcalidrawGenerator` to coordinator pattern using strategy pattern
- Extracted all node-specific generation logic into specialized generator strategies
- Removed unused methods (`createArrowsWithEllipsis`, `createArrowWithBinding`, deprecated wrappers)
- Extracted registry initialization into `registerNodeGenerators()` method
- Improved test coverage from 79.15% to 95.97% statements
- Improved branch coverage from 73.75% to 90.07%
- Improved function coverage from 56.03% to 100%
- Improved line coverage from 79.39% to 96.29%
- Extracted magic numbers into constants module
- Centralized element creation logic into factory pattern
- Separated concerns into focused utility classes
- Improved code maintainability and testability
- Updated architecture documentation to reflect new modular structure
- Simplified and reorganized documentation structure:
  - Created `PROJECT_STRUCTURE.md` for detailed project organization
  - Moved detailed architecture content to `ARCHITECTURE.md`
  - Removed duplicate Quick Start section from `PROJECT_OVERVIEW.md`
  - Removed `REFACTORING_PLAN.md` (refactoring complete, info preserved in CHANGELOG and ARCHITECTURE)
  - Updated `QUICKSTART.md` to include npm package installation option

### Fixed
- Fixed TypeScript compilation errors in test files
- Fixed branch coverage for `GeometryUtils` class (now 100%)
- Fixed all test failures during incremental refactoring phases

## [0.1.6] - 2025-11-27

### Added
- Added "Additional advantages of using Excalidraw" section to README highlighting:
  - Ability to edit or extend graphical plans directly in Excalidraw
  - Export to PNG or SVG for sharing in documentation and presentations
  - Real-time collaborative editing capabilities
  - Layer annotations and styling for emphasis
  - Maintain visualization as a living artifact

### Changed
- Enhanced README introduction with clearer description of Excalidraw benefits
- Improved documentation about Excalidraw's editing and collaboration features

## [0.1.5] - 2025-11-27

### Changed
- Improved README documentation with clearer formatting and descriptions
- Enhanced Example section with better structure (Input/Output/Output Analysis)
- Updated API documentation for better clarity
- Improved documentation about test fixtures and examples
- Updated roadmap to mark interactive web interface as completed

### Added
- Added reference to [plan-visualizer](https://nga-tran.github.io/plan-visualizer) UI app as primary viewing option
- Enhanced documentation about visualization features and annotations

## [0.1.4] - 2025-11-25

### Added
- Added execution plan analysis documentation with annotated diagrams
- Example visualization with analysis annotations showing how to interpret execution plans

### Changed
- Updated README with output analysis section and annotated diagram example
- Removed completed roadmap item for plan comparison visualization

## [0.1.3] - 2025-11-25

### Added
- Support for `SortMergeJoin` and `SortMergeJoinExec` operators
- Display of `preserve_order=true` property in RepartitionExec (shown in dark red)
- Display of `sort_exprs` property in RepartitionExec (shows column names only)
- Column name labels on arrows connecting inputs to HashJoinExec and SortMergeJoin
- Integration test suite (`tests/integration.test.ts`) with 27 test cases
- Test fixtures organization: SQL files in `tests/`, expected outputs in `tests/expected/`
- Automatic normalization of non-deterministic fields in Excalidraw JSON for test comparisons

### Changed
- Removed deprecated `fontSize` configuration option from CLI code
- Removed deprecated `fontSize` configuration option from documentation
- Updated all examples to use `operatorFontSize` and `detailsFontSize` instead
- Updated CLI documentation to remove deprecated `--font-size` option
- Improved UnionExec arrow positioning to correctly connect child rectangles to parent
- Enhanced RepartitionExec sort order preservation logic for Hash and RoundRobinBatch partitioning
- Refactored `examples/` folder to `tests/` folder to better reflect dual purpose (test fixtures and examples)
- Reorganized test structure: unit tests in `src/`, integration tests in `tests/`
- Updated all documentation to reference `tests/` directory instead of `examples/`
- Improved test organization following Jest best practices

### Fixed
- Fixed arrow positioning in UnionExec when children have different widths
- Fixed arrow connections within UnionExec child subtrees after element shifting
- Fixed RepartitionExec sort order preservation for Hash and RoundRobinBatch partitioning modes

## [0.1.2] - 2025-11-23

### Changed
- Updated CI/CD pipeline configuration
- Added more colors to properties
- Updated README with examples

## [0.1.1] - 2025-11-22

### Changed
- Updated package repository information
- Prepared for npm publication

## [0.1.0] - 2025-11-17

### Added
- First release of plan-viz
- Convert Apache Data Fusion execution plans to Excalidraw format
- Parser for Apache Data Fusion Physical Execution Plans
- Excalidraw JSON generator
- CLI tool for converting plans
- Support for nested execution plan structures
- Configurable node dimensions and spacing
- Library and CLI interfaces
- Comprehensive test suite with >80% coverage
- TypeScript support with full type definitions
- Google TypeScript style guide compliance
- Clean Code architecture with SOLID principles
- Jest testing framework integration
- ESLint and Prettier configuration
- Commitizen for conventional commits
