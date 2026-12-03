# MaterializedCteScanExec

| Field | Value |
|---|---|
| Status | Implemented |
| Priority | P2 |
| Wave | E (DataFusion 56; one change with `MaterializedCteExec`) |
| Children | 0 |
| Copy from | `src/generators/generators/leaf-node.generator.ts` (`workTableLeafOptions()`) |
| DataFusion | `datafusion-physical-plan` 56.0.0 `materialized_cte::MaterializedCteScanExec` (`datafusion/physical-plan/src/materialized_cte.rs` at `7e7ae72`) |

## What it does

A leaf for each reference to a materialized CTE. It replays the buffer of the
[`MaterializedCteExec`](materialized-cte-exec.md) with the same internal id. The
planner creates it with the session's `target_partitions`
(`datafusion/core/src/physical_planner.rs:944-951`) and binds scans to producers
over the whole plan, because "a scan inside a scalar subquery is planned in a
separate subtree" (`:321-325`). The first scan to execute triggers the body; scan
partition `p` then streams the buffered body partitions `p, p+n, ...`, where `n` is
the scan's own partition count (`materialized_cte.rs:418-423`), so every scan
returns all body rows. A scan declares `UnknownPartitioning(partitions.max(1))`,
final emission, no ordering and cooperative scheduling (`:676-698`), and executing
an unbound scan is an internal error (`:794-800`). History:
[apache/datafusion#25580](https://github.com/apache/datafusion/pull/25580), first
released in 56.0.0. DataFusion main adds a printed `projection=` when it prunes body
columns ([apache/datafusion#26274](https://github.com/apache/datafusion/pull/26274),
unreleased).

## EXPLAIN contract

```
MaterializedCteExec: name=r
  DataSourceExec: partitions=1, partition_sizes=[1]
  HashJoinExec: mode=CollectLeft, join_type=Inner, on=[(k@0, k@0)], projection=[k@1, v@2]
    CoalescePartitionsExec
      MaterializedCteScanExec: name=r
    RepartitionExec: partitioning=RoundRobinBatch(4), input_partitions=1
      FilterExec: v@1 = 10
        DataSourceExec: partitions=1, partition_sizes=[1]
```

Verbatim from `datafusion/sqllogictest/test_files/cte_materialized.slt:405-412` at
56.0.0. Format (`materialized_cte.rs:745-754`): Default and Verbose print
`MaterializedCteScanExec: name=<name>`; main appends `, projection=[<columns>]`. Ids
and partition counts are never printed. `EXPLAIN ANALYZE` prints baseline metrics,
for example `metrics=[output_rows=4, <slt:ignore>]` (`cte_materialized.slt:95`). The
parser already extracts `name` and `projection`; no parser change is needed.

## Visualization

- Layout: leaf box from `materializedCteScanLeafOptions()`, wide enough for the
  one-line title.
- Details: `name=<name>`, `projection=[...]` when printed, and
  `partitions: unknown` when no count is established, as data sources show
  `file groups: unknown`.
- Arrows out: one arrow with an unknown stream count, because EXPLAIN never prints
  the planner's `target_partitions`. When consumer metadata such as a parent's
  `input_partitions` establishes the count, the scan draws that many arrows and
  drops the unknown line. The count never comes from the body or from other scans:
  each scan deals the body partitions modulo its own count. No sort order.
- Count evidence: `materialized CTE scan partitions not printed`, unless consumer
  metadata sets it; the custom-operator fallback never applies.
- Special glyphs: none. Pairing with the producer is by the visible `name=`.
- Distributed: no evidence; never draw a scan-to-producer relationship across tasks
  or stages.
- Limits: an unknown count is drawn as an ordinary arrow plus the note, so
  downstream counts can look definite; a union of two scans draws 2 streams where
  `target_partitions=4` gives 8.

## Tests

Unit (`src/generators/__tests__/operators/materialized-cte-scan-exec.test.ts`): a
one-line title with `name=`, `projection=` when printed, one arrow whose count stays
unknown, a consumer input count that removes the note, and no body count from the
producer. Analysis (`src/analysis/__tests__/materialized-cte-partitions.test.ts`):
explicit unknown evidence instead of the body count, and consumer metadata still
setting a scan count.

Integration: covered by `tests/materialized_cte_union.sql`,
`tests/materialized_cte_recursive.sql` and
`tests/materialized_cte_scalar_subquery.sql`, shared with `MaterializedCteExec`.

## Verify

```bash
npx jest --coverage=false src/generators/__tests__/operators/materialized-cte-scan-exec.test.ts
./scripts/verify-operator.sh materialized
```

## Files this operator may touch

Its unit test, the shared `tests/materialized_cte_*.sql` fixtures and expected
scenes, one register line in `excalidraw.generator.ts`,
`materializedCteScanLeafOptions()` and the analyzed-count leaf option in
`leaf-node.generator.ts`, and the scan rule in `src/analysis/partition-analysis.ts`.

## Out of scope

Parser changes, resolving scans to producers (needed only by a future connector
view), propagating a count from one scan to another, typing scan metrics beyond
baseline names, and tree-format input.
