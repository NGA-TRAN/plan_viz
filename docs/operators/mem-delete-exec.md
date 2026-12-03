# MemDeleteExec

| Field | Value |
|---|---|
| Status | Implemented |
| Priority | P2 |
| Wave | E (DataFusion 56; one change with `MemUpdateExec` and `DmlResultExec`) |
| Children | 0 |
| Copy from | `src/generators/generators/leaf-node.generator.ts` |
| DataFusion | `datafusion-catalog` 56.0.0, private `MemDeleteExec` in `datafusion/catalog/src/memory/table.rs` at `7e7ae72` (not part of `datafusion-physical-plan`) |

## What it does

The physical plan of `DELETE FROM t [WHERE ...]` on an in-memory `MemTable`, built
by its `delete_from` hook (`table.rs:251`), which calls `delete_from_inner`
(`:360-373`). Building it changes no row, so `EXPLAIN DELETE` leaves the table
intact (`:511-515`). When executed, which is only valid for partition 0
(`:603-613`), it deletes matching rows from every table partition; without `WHERE`
it deletes every row (`:671`). It emits one non-null UInt64 `count` row in a
single, final, bounded partition (`:474-500`, `:640-691`). A statement proven to
match nothing is planned as a memory `DataSourceExec` that yields count 0 instead
(`datafusion/core/src/physical_planner.rs:1084-1086`, `:2745-2755`). Other table
providers return their own plans from the `delete_from` hook
([apache/datafusion#19142](https://github.com/apache/datafusion/pull/19142)).

History: [apache/datafusion#25040](https://github.com/apache/datafusion/pull/25040)
(closes [#24656](https://github.com/apache/datafusion/issues/24656)) replaced
[`DmlResultExec`](dml-result-exec.md), which had applied the delete while planning.
First released in 56.0.0.

## EXPLAIN contract

```
CooperativeExec
  MemDeleteExec: predicate=[CAST(a@0 AS Int64) = 1, CAST(b@1 AS Int64) = 2, c@2 > CAST(3 AS Float64), CAST(d@3 AS Int64) != 4]
```

Verbatim from `datafusion/sqllogictest/test_files/delete.slt:38-39` at 56.0.0. A
delete without a predicate prints bare `MemDeleteExec` (`:25-26`). `delete.slt`
sets `datafusion.optimizer.max_passes = 0`, which is why `1 = 1, true` survive in
`:65`.

Format (`table.rs:548-566`): every format prints `MemDeleteExec`, then
`: predicate=[p1, p2, ...]` only when there are predicates, the conjuncts joined
with ", " (`:502-509`). String literals print unquoted. There is no `metrics()`
override, so `EXPLAIN ANALYZE` prints `metrics=[]`. The parser already extracts
`predicate`; no parser change is needed.

## Visualization

- Layout: leaf box from `dmlCountLeafOptions()`, shared with `MemUpdateExec` and
  `DmlResultExec`.
- Arrows out: exactly one, labelled `count`, with no sort order. Partition analysis
  declares one partition (`single partition operator`), even over a contradictory
  consumer hint.
- Details: a `predicate=` header, then one conjunct per line with `@N` column
  indices removed, as in `FilterExec`. Without a printed predicate, with or without
  `metrics=[]`, the box states `all rows (no predicate)`. A printed empty list stays
  `predicate=[]`.
- Width: the box widens to its widest line, from 300 to 520 px; longer lines wrap
  inside the box, so no conjunct is dropped.
- Special glyphs: none. Distributed: not applicable; a `MemTable` is process-local.
- Limits: a string literal containing ", " splits into separate lines, and a literal
  such as `'x@1'` loses its `@1`, as in `FilterExec`.

## Tests

Unit (`src/generators/__tests__/operators/mem-delete-exec.test.ts`): one line per
conjunct without indices, literal conjuncts kept whole, bounded width with wrapping
that drops nothing, the `all rows` line with and without `metrics=[]`, and one
unordered `count` stream. Partition inference
(`src/parsers/__tests__/partition-inference.test.ts`): one partition for the bare and
predicate forms.

Integration:

- `tests/mem_delete_all.sql` (`delete.slt:10-26`)
- `tests/mem_delete_predicate.sql` (`delete.slt:10-39`)

## Verify

```bash
npx jest --coverage=false src/generators/__tests__/operators/mem-delete-exec.test.ts
./scripts/verify-operator.sh mem_delete
```

## Files this operator may touch

Its unit test and `tests/mem_delete_*.sql` with expected scenes, one register line
in `excalidraw.generator.ts`, the shared `dmlCountLeafOptions()` with the opt-in
output-label and fitted-width leaf options, and the single-partition contract in
`src/analysis/partition-analysis.ts`.

## Out of scope

Parser changes, any notion that the table changed (`EXPLAIN` never mutates in
56.0.0), structural-analysis rules, and DML plans of other table providers.
