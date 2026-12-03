# AsOfJoinExec

| Field | Value |
|---|---|
| Status | Implemented |
| Priority | P1 |
| Wave | E (DataFusion 56) |
| Children | 2 |
| Copy from | `src/generators/generators/piecewise-merge-join-node.generator.ts` |
| DataFusion | `datafusion-physical-plan` 56.0.0 `joins::AsOfJoinExec` (`datafusion/physical-plan/src/joins/asof_join.rs` at `7e7ae72a820e`) |

## What it does

Broadcast, left-preserving ASOF join with Snowflake semantics: it emits exactly
one row per left row and, within the optional equality-key group, picks the
closest right row that satisfies one ordered comparison (`l.ts >= r.ts` selects
the greatest eligible `r.ts`; `<=` the smallest; `asof_join.rs:5-14`). The right
input is collected once, in partition 0 through a shared once-future, and every
left partition scans it independently, so the left input stays partitioned
(`asof_join.rs:16-18`, `469-492`). It appears for
`SELECT ... FROM l ASOF JOIN r MATCH_CONDITION (l.ts >= r.ts) [ON l.k = r.k | USING (k)]`
and through the DataFrame API. First released in 56.0.0
([apache/datafusion#23828](https://github.com/apache/datafusion/pull/23828); embedded
projection from [#24873](https://github.com/apache/datafusion/pull/24873)).

## EXPLAIN contract

```
FilterExec: val@1 != a2 AND id@0 != character_length(val@1)
  AsOfJoinExec: on=[(grp = grp)], match=[ts >= ts], projection=[id@0, val@5]
    SortExec: expr=[grp@1 ASC, ts@2 ASC], preserve_partitioning=[true]
      RepartitionExec: partitioning=RoundRobinBatch(4), input_partitions=1
        FilterExec: id@0 > 1
          DataSourceExec: partitions=1, partition_sizes=[1]
    SortExec: expr=[grp@0 ASC, ts@1 ASC], preserve_partitioning=[false]
      DataSourceExec: partitions=1, partition_sizes=[1]
```

Verbatim from `datafusion/sqllogictest/test_files/asof_join.slt:461-468` at 56.0.0
(also `:277-281` for the single-partition form and `:399` for CAST keys).

Format (`asof_join.rs:302-351`): Default and Verbose print
`AsOfJoinExec: on=[(l = r), ...], match=[l op r]` followed by an optional
`, projection=[name@index, ...]`. `on` and `match` use `fmt_sql`, so they carry no
`@index`; `on=[]` means no equality keys. Projection indices address the
left-then-right join schema. EXPLAIN ANALYZE appends `metrics=[...]` with
`build_mem_used`, the peak memory of the collected right input (`:936-954`).
Upstream prints only `>=` examples with one equality key. No parser change is needed.

## Visualization

- Layout: two-input horizontal in printed order with the shared join placement;
  throws unless there are exactly 2 children.
- Arrows in → arrows out: the left child's `N` streams and the right child's
  streams come in; `N` go out, because output partitioning is the left
  partitioning projected through the join (`:253-293`). The right input must be a
  single partition (`:362-376`, checked at `:474-479`). Left arrows land on the left
  half of the central region and right arrows on the right half, so the inputs do
  not cross. Zero left streams draw no output; more than 8 streams use the shared
  omission marker.
- Sort-order: the output keeps the left order (`maintains_input_order() = [true, false]`,
  `:385-389`) up to the first sort column that `projection=` drops or that cannot be
  traced to its left index. Unknown left columns give no order. Right order is never used.
- Count evidence: child contract in `src/analysis/partition-analysis.ts`; output =
  left count (evidence `as-of join left partitions`). Unknown stays unknown.
- If distributed: no evidence (`datafusion-distributed` `f95c64b` has no ASOF plan).
- Special glyphs: none, because the operator uses ordered cursors, not a hash table.
- Details: `on=[...]` and `match=[...]` as printed; long expressions wrap through the
  adaptive layout. `projection=` becomes output-column labels without `@N`, as in
  `HashJoinExec`, so a root join shows no projection. Without `projection=`, the
  output columns are the left columns followed by the right columns. Both cases use
  the shared join output-column rule.

## Tests

Unit (`src/generators/__tests__/operators/as-of-join-exec.test.ts`): shape and
details, `on=[]`, 4 + 1 in and 4 out without crossing, a malformed multi-partition
right input, projection labels, the surviving or dropped left sort prefix, ignored
right order, unknown left columns, zero left streams, 16 partitions with omission
markers, and the invalid child count. Analysis
(`src/analysis/__tests__/partition-analysis.test.ts`): left, zero and unknown counts.

Integration:

- `tests/join_asof_basic.sql` (`asof_join.slt:277-281`)
- `tests/join_asof_partitioned.sql` (`asof_join.slt:461-468`)
- `tests/join_asof_parquet.sql` (DataFusion 56.0.0 CLI, `target_partitions=4`,
  sanitized file names)

## Verify

```bash
npx jest --coverage=false src/generators/__tests__/operators/as-of-join-exec.test.ts \
  src/analysis/__tests__/partition-analysis.test.ts
npx jest --coverage=false tests/integration.test.ts -t join_asof
```

## Files this operator may touch

Owned files only (`as-of-join-node.generator.ts`, its unit test,
`tests/join_asof_*.sql` and expected scenes), plus one register line in
`excalidraw.generator.ts`. Coordinated shared edits: the `AsOfJoinExec` rule and
test in `src/analysis/partition-analysis.ts`, the registry coverage list in
`text-bindings.test.ts`, the operator catalog, `MISSING_OPERATORS.md` and
`CHANGELOG.md`.

## Out of scope

Parser changes, new public API, styling overhaul, structural-analysis rules,
`build_mem_used` typing in metric views (the metric catalog types it only for
`HashJoinExec`, so an `AsOfJoinExec` value stays an untyped observation), a diagnostic for a multi-partition right child,
and tree-format input. Join-side column labels can touch shallow input arrows; this
comes from the shared join-label placement and also appears in existing join
fixtures, so changing it is a separate visual change.
