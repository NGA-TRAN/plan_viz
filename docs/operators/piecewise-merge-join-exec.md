# PiecewiseMergeJoin (PiecewiseMergeJoinExec)

| Field | Value |
|---|---|
| Status | Implemented |
| Priority | P1 |
| Wave | B |
| Children | 2 |
| Copy from | `src/generators/generators/sort-merge-join-node.generator.ts` |
| DataFusion | `joins::PiecewiseMergeJoinExec` (`name()`), printed as `PiecewiseMergeJoin`; contract checked against 56.0.0 (`7e7ae72`) |

## What it does

Joins on a single range comparison (`<`, `<=`, `>`, `>=`). The first child is
the buffered side and the second is streamed. The operator is experimental and
off by default (`datafusion.optimizer.enable_piecewise_merge_join`,
`datafusion/common/src/config.rs:1849-1852`).

## EXPLAIN contract

```
PiecewiseMergeJoin: operator=Gt, join_type=Inner, on=(t1_id > t2_id)
  SortExec: expr=[t1_id@0 ASC], preserve_partitioning=[false]
    ...
  RepartitionExec: partitioning=RoundRobinBatch(4), input_partitions=1
    ...
```

Properties: `operator` (`Lt`, `LtEq`, `Gt`, `GtEq`), `join_type` and
`on=(left op right)` (`joins/piecewise_merge_join/exec.rs:952-976`). DataFusion
55.1.0, 55.3.0 and main print the same text. The earlier plan-viz input
`PiecewiseMergeJoinExec: join_type=..., on=[(l@0, r@0)], op=...` stays supported
and follows the same contract.

## Visualization

- Two children, horizontal; throw if not 2. No hash-table ellipse.
- Title: the printed operator name. Details: `operator`, `join_type`, `on`
  (legacy input: `op`).
- Output arrows: the **streamed (second)** child's partition count for every join
  type (`exec.rs:447-448`, `joins/utils.rs:2115`). Partition analysis applies the
  same rule to both names.
- The buffered side is required as a single partition except for `RightSemi`,
  `RightAnti` and `RightMark` (`exec.rs:544-562`); plan-viz draws the partitions
  its child prints.
- Sort order: `RightSemi`, `RightAnti` and `RightMark` keep the streamed child's
  order; other join types declare none (`exec.rs:461-482`). DataFusion 55.3.0
  declared none for any join type.
- Output columns: both inputs' columns, through the shared join-output rule.

## Tests

Unit — `src/generators/__tests__/operators/piecewise-merge-join-exec.test.ts`:

- Printed name, properties and arity; the legacy format still renders
- Output partitions follow the streamed child (both names); order per join type

Partition analysis — `src/parsers/__tests__/upstream-operators.test.ts`: the
streamed-partition rule for both names.

Integration:

- `tests/join_piecewise_merge.sql` + expected

## Verify

```bash
./scripts/verify-operator.sh join_piecewise
```

## Files this operator may touch

Owned files + `register('PiecewiseMergeJoin', ...)` and
`register('PiecewiseMergeJoinExec', ...)`, plus the operator's partition rule in
`src/analysis/partition-analysis.ts`.

## Out of scope

Operator-specific `op` icons.
