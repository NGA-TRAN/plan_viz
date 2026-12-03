# MaterializedCteExec

| Field | Value |
|---|---|
| Status | Implemented |
| Priority | P2 |
| Wave | E (DataFusion 56; one change with `MaterializedCteScanExec`) |
| Children | 2 |
| Copy from | `src/generators/generators/recursive-query-node.generator.ts` |
| DataFusion | `datafusion-physical-plan` 56.0.0 `materialized_cte::MaterializedCteExec` (`datafusion/physical-plan/src/materialized_cte.rs` at `7e7ae72`) |

## What it does

Producer of a `WITH name AS MATERIALIZED (...)` CTE. Child 0 is the CTE body and
child 1 the continuation, the query that declared the CTE. Its output is the
continuation's: it copies the continuation's plan properties, and `execute(p)`
runs `continuation.execute(p)` (`materialized_cte.rs:487-500`, `:597-605`). The
body does not stream through this node. When the first bound
[`MaterializedCteScanExec`](materialized-cte-scan-exec.md) executes, every body
partition runs once into a shared, spillable buffer, a full pipeline break, and
each scan replays that buffer (`:321-334`, `:418-423`). If no scan remains, the
body never runs (`cte_materialized.slt:576-584`). Planning returns the bare
continuation for a CTE without scans, and an unbounded body is a planning error
(`datafusion/core/src/physical_planner.rs:1987-2004`). SQL needs the explicit
keyword, which sqlparser accepts only in the PostgreSQL dialect in 56.0.0
(`cte_materialized.slt:8-10`). History:
[apache/datafusion#25580](https://github.com/apache/datafusion/pull/25580), first
released in 56.0.0.

## EXPLAIN contract

```
MaterializedCteExec: name=c
  ProjectionExec: expr=[k@0 as k, CAST(v@1 AS Int64) * 2 as v2]
    DataSourceExec: partitions=1, partition_sizes=[1]
  UnionExec
    FilterExec: v2@1 > 30, projection=[k@0]
      MaterializedCteScanExec: name=c
    FilterExec: v2@1 < 30, projection=[k@0]
      MaterializedCteScanExec: name=c
```

Verbatim from `datafusion/sqllogictest/test_files/cte_materialized.slt:59-66` at
56.0.0. Other shapes: a recursive body under `RepartitionExec: RoundRobinBatch(4)`
(`:313-332`) and a scan on a `CollectLeft` build side (`:405-412`).

Format (`materialized_cte.rs:514-523`): Default and Verbose print
`MaterializedCteExec: name=<name>`; the CTE id is not printed. `EXPLAIN ANALYZE`
prints the buffer's spill metrics and `buffered_rows` counter, for example
`metrics=[spill_count=0, <slt:ignore>buffered_rows=4]` (`cte_materialized.slt:88`,
`materialized_cte.rs:321-334`, `:607-609`). The parser already extracts `name`; no
parser change is needed.

## Visualization

- Layout: a 300 × 125 px box with the title and `name=`; the body is placed on the
  left and the continuation on the right, as `RecursiveQueryExec` places its terms.
  It throws unless there are exactly 2 children.
- Arrows in: the body's streams end at a `buffer` ellipse on the body side of the
  box, because they fill the shared buffer once. The ellipse has the shape of the
  `CollectLeft` hash table but the node color. The continuation's streams end on the
  right half of the bottom edge. More than 8 streams on either side use the shared
  omission marker.
- Arrows out: the continuation's streams, columns and sort order
  (`maintains_input_order` is `[false, true]`, `materialized_cte.rs:589-591`). Body
  partitions never map to output partitions; the body can have more streams because
  `benefits_from_input_partitioning` is `[true, false]` (`:593-595`).
- Count evidence: partition analysis takes the continuation's count
  (`materialized CTE continuation partitions`), never the body's; an unknown
  continuation leaves the producer unknown.
- Metrics: as with other registered operators, metrics leave the box text and
  remain in metric views.
- Distributed: no evidence. datafusion-distributed `f95c64b` has no such plans, and
  the 56.0.0 proto has no physical encoding for them.
- Limits: scans link to their producer only through the visible `name=`; there are
  no scan-to-buffer connectors. A zero-stream continuation draws one arrow, the
  `HashJoinExec` convention, although analysis records 0.

## Tests

Unit (`src/generators/__tests__/operators/materialized-cte-exec.test.ts`): name and
buffer glyph instead of the neutral property list, body left and continuation
right, side column labels beside their arrows after adaptive layout, body streams
ending at the buffer with the continuation's streams as output, the omission marker
for 16 body streams, the continuation's columns and order, and the child-count
error. Analysis
(`src/analysis/__tests__/materialized-cte-partitions.test.ts`): the continuation
count, a zero-partition continuation, an unknown continuation over a known body,
and a producer without both children.

Integration:

- `tests/materialized_cte_union.sql` (`cte_materialized.slt:40-66`, plan from
  datafusion-cli 56.0.0)
- `tests/materialized_cte_recursive.sql` (`cte_materialized.slt:288-332`, plan from
  datafusion-cli 56.0.0; 4 body streams and scans under `CrossJoinExec`)
- `tests/materialized_cte_scalar_subquery.sql` (datafusion-cli 56.0.0; a scan inside
  a scalar subquery)

## Verify

```bash
npx jest --coverage=false src/generators/__tests__/operators/materialized-cte-exec.test.ts \
  src/analysis/__tests__/materialized-cte-partitions.test.ts
./scripts/verify-operator.sh materialized
```

## Files this operator may touch

`materialized-cte-node.generator.ts`, its unit test, the shared
`tests/materialized_cte_*.sql` fixtures and expected scenes, one register line in
`excalidraw.generator.ts`, and the producer rule in
`src/analysis/partition-analysis.ts`.

## Out of scope

Parser changes, scan-to-producer connectors (a possible later optional view),
typing `buffered_rows` in metric views (it has no catalog definition), and
structural-analysis rules for the pipeline break, retained state and spilling.
