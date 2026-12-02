# Optional-view fixtures

Each case contains saved physical EXPLAIN text in `input.sql`, a `case.json` map
of view names to API options, and `expected/<view>.excalidraw`. These are synthetic
inputs, not executable SQL and not copies of private plans. `partitions` reduces
public datafusion-cli 50.1 `EXPLAIN ANALYZE VERBOSE` output for a `range()` query
to its partition-labeled `output_rows` values.

`QueryMetricsExec` is a synthetic, neutral wrapper carrying query-metric fields.
It exercises generic operator rendering; it does not claim an upstream operator
implementation or execution guarantees. Metric interpretation requires the
explicit metric profile and does not depend on a vendor-specific wrapper name.

Every case has a default expected scene. Optional expectations cover labels,
four palettes, white exact-zero fills, missing values, conflicts, raw fields,
cohorts separated by a metric label,
structural/combined views, task-map ownership, a hidden maximum, and a scalar that
must not be copied onto task boxes. Profiles in manifests are explicit assumptions.

`tests/plan-views.test.ts` checks full deterministic scenes, pairing and bindings.
`tests/plan-view.test.ts` separately checks every existing SQL fixture against the
legacy API with both modes off. Use `node scripts/verify-plan-views.cjs` after
building for browser/API parity and actual editor dragging. Pass an output directory
and `spectrum` to also check the grouped Spectrum legend, for example
`node scripts/verify-plan-views.cjs tmp/plan-views-spectrum spectrum`. Inspect drawings
before updating expectations; follow the visualization policy in `AGENTS.md`.
