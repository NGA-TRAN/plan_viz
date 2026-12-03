# DmlResultExec

| Field | Value |
|---|---|
| Status | Implemented |
| Priority | P2 |
| Wave | E (one change with the DataFusion 56 `MemDeleteExec` and `MemUpdateExec`) |
| Children | 0 |
| Copy from | `src/generators/generators/leaf-node.generator.ts` |
| DataFusion | `datafusion-catalog` 55.1.0 to 55.3.0, private `DmlResultExec` in `datafusion/catalog/src/memory/table.rs` (line numbers from 55.3.0) |

## What it does

The DataFusion 55 result of `DELETE` and `UPDATE` on an in-memory `MemTable`. The
`delete_from` and `update` hooks change the rows while planning, so `EXPLAIN` itself
mutates the table, and return this leaf with the total (`table.rs:267-329`,
`:331-463`). It emits one UInt64 `count` row in `UnknownPartitioning(1)` and has no
children (`:513-573`). DataFusion 56 replaced it with
[`MemDeleteExec`](mem-delete-exec.md) and [`MemUpdateExec`](mem-update-exec.md)
([apache/datafusion#25040](https://github.com/apache/datafusion/pull/25040)).

## EXPLAIN contract

```
CooperativeExec
  DmlResultExec: rows_affected=0
```

Verbatim from `datafusion/sqllogictest/test_files/delete.slt:39` at 55.3.0 (also
`update.slt:38`). Format: `DmlResultExec: rows_affected=N` (`table.rs:552`). The
parser already extracts `rows_affected`; no parser change is needed.

## Visualization

- Layout: leaf box from `dmlCountLeafOptions()`, shared with the DataFusion 56 DML
  operators, with the single detail line `rows_affected=N`.
- Arrows out: exactly one, labelled `count`, with no sort order. Partition analysis
  declares one partition (`single partition operator`).
- Special glyphs: none.
- Limits: the drawing does not show that the rows already changed while planning.

## Tests

Unit (`src/generators/__tests__/operators/dml-result-exec.test.ts`): the
`rows_affected` line and one `count` stream. Partition inference
(`src/parsers/__tests__/partition-inference.test.ts`): one partition.

Integration: `tests/dml_result_delete.sql` (55.3.0 `delete.slt:23-39`).

## Verify

```bash
npx jest --coverage=false src/generators/__tests__/operators/dml-result-exec.test.ts
./scripts/verify-operator.sh dml_result
```

## Files this operator may touch

Its unit test and `tests/dml_result_*.sql` with expected scenes, one register line
in `excalidraw.generator.ts`, the shared `dmlCountLeafOptions()` in
`leaf-node.generator.ts`, and the single-partition contract in
`src/analysis/partition-analysis.ts`.

## Out of scope

Parser changes and any notion that the table changed.
