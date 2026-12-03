# MemUpdateExec

| Field | Value |
|---|---|
| Status | Implemented |
| Priority | P2 |
| Wave | E (DataFusion 56; one change with `MemDeleteExec` and `DmlResultExec`) |
| Children | 0 |
| Copy from | `src/generators/generators/leaf-node.generator.ts` |
| DataFusion | `datafusion-catalog` 56.0.0, private `MemUpdateExec` in `datafusion/catalog/src/memory/table.rs` at `7e7ae72` (not part of `datafusion-physical-plan`) |

## What it does

The physical plan of `UPDATE t SET c = expr, ... [WHERE ...]` on an in-memory
`MemTable`, built by its `update` hook (`table.rs:268`), which calls
`update_inner` (`:377-420`). Building it changes no row (`:693-697`). When
executed, which is only valid for partition 0 (`:809-819`), it evaluates the `SET`
expressions on matching rows of every table partition; without `WHERE` it updates
every row (`:892`). It emits one non-null UInt64 `count` row with the number of
changed rows, in a single, final, bounded partition (`:474-500`, `update_rows` from
`:860`). A statement proven to match nothing is planned as a memory
`DataSourceExec` that yields count 0 instead
(`datafusion/core/src/physical_planner.rs:1118-1120`, `:2745-2755`).

History: the same change and release as [`MemDeleteExec`](mem-delete-exec.md);
[apache/datafusion#25040](https://github.com/apache/datafusion/pull/25040) replaced
[`DmlResultExec`](dml-result-exec.md), which 55.x still prints (`update.slt:38`,
`:49` at 55.3.0).

## EXPLAIN contract

```
CooperativeExec
  MemUpdateExec: set=[a=CAST(c@2 + CAST(1 AS Float64) AS Int32), b=CAST(a@0 AS Utf8View), c=c@2 + 1, d=CAST(b@1 AS Int32)]
```

Verbatim from `datafusion/sqllogictest/test_files/update.slt:35-36` at 56.0.0 (also
`:24-25`: `set=[a=CAST(1 AS Int32), b=CAST(2 AS Utf8View), c=3, d=CAST(NULL AS Int32)]`).
Both upstream examples come from statements without `WHERE`; datafusion-cli 56.0.0
prints the `predicate=` form shown in `tests/mem_update_predicate.sql`.

Format (`table.rs:754-772`): every format prints `MemUpdateExec: set=[col=expr, ...]`,
only the assigned columns in table-field order (`:738-751`), then
`, predicate=[p1, ...]` only when there are predicates. String literals print
unquoted. The parser already extracts `set`, keeping its nested `=` signs, and
`predicate`; no parser change is needed.

## Visualization

- Layout: leaf box from `dmlCountLeafOptions()`, shared with `MemDeleteExec` and
  `DmlResultExec`.
- Arrows out: exactly one, labelled `count`, with no sort order. Partition analysis
  declares one partition (`single partition operator`).
- Details: a `set=` header with one assignment per line, then a `predicate=` header
  with one conjunct per line, both with `@N` column indices removed and never split
  inside an expression. Without a printed predicate the box states
  `all rows (no predicate)`. A printed empty list stays `set=[]` or `predicate=[]`.
- Width: the box widens to its widest line, from 300 to 520 px; longer lines wrap
  inside the box, so no assignment or conjunct is dropped.
- Special glyphs: none. Distributed: not applicable, as for `MemDeleteExec`.
- Limits: a string literal containing ", " splits into separate lines, and a literal
  such as `'x@1'` loses its `@1`, as in `FilterExec`. Columns the statement leaves
  unchanged are not shown, because the display omits them.

## Tests

Unit (`src/generators/__tests__/operators/mem-update-exec.test.ts`): one line per
assignment with nested `=` and `CAST` expressions kept whole, the widest assignment
fitted on one line, predicate lines after the assignments, wrapping that drops no
predicate line, printed empty lists, and one `count` stream. Partition inference
(`src/parsers/__tests__/partition-inference.test.ts`): one partition with and without
a predicate.

Integration:

- `tests/mem_update_literals.sql` (`update.slt:10-25`)
- `tests/mem_update_exprs.sql` (`update.slt:10-36`)
- `tests/mem_update_predicate.sql` (datafusion-cli 56.0.0)

## Verify

```bash
npx jest --coverage=false src/generators/__tests__/operators/mem-update-exec.test.ts
./scripts/verify-operator.sh mem_update
```

## Files this operator may touch

Its unit test and `tests/mem_update_*.sql` with expected scenes, one register line
in `excalidraw.generator.ts`, the shared `dmlCountLeafOptions()` in
`leaf-node.generator.ts`, and the single-partition contract in
`src/analysis/partition-analysis.ts`.

## Out of scope

Parser changes, structural-analysis rules, and DML plans of other table providers.
