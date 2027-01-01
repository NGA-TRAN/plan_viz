# PartitionedTopKExec

Status: **Proposed** · P2 · one child · default single-node and distributed diagrams.
Requires [visual approval](../../AGENTS.md#visualization-stability-and-user-approval).
Use the existing unary generator pattern (`filter-node.generator.ts`).

## EXPLAIN contract

This is a separate physical operator, not the `SortExec: TopK(fetch=N)`
qualifier. The [window TopN rule](https://github.com/apache/datafusion/blob/f473f56dcbd4247c8c1ce38c42f674e1d58a5496/datafusion/physical-optimizer/src/window_topn.rs)
can replace a filtered ranking window. It is [opt-in on 56.1.0](https://github.com/apache/datafusion/blob/f473f56dcbd4247c8c1ce38c42f674e1d58a5496/datafusion/common/src/config.rs#L1668)
and [enabled by default on main](https://github.com/apache/datafusion/blob/d3c357d36c0d046d6e5f10c73ae9fb518bf86a46/datafusion/common/src/config.rs#L1651).

```text
PartitionedTopKExec: fn=rank, fetch=3, partition=[shop@0], order=[amount@1 DESC]
  DataSourceExec: partitions=1
```

The [formatter and execution contract](https://github.com/apache/datafusion/blob/f473f56dcbd4247c8c1ce38c42f674e1d58a5496/datafusion/physical-plan/src/sorts/partitioned_topk.rs#L345-L456)
use `fn`, `fetch`, `partition`, `order` and optional `emit=[field name]`.
Existing parsing suffices. The partition expressions identify window groups,
not physical streams. The input must be key-partitioned; output keeps the
child's physical partitioning, not its incoming order. The operator produces
final results. Do not infer a global order or unprinted partition-key directions.

## Proposed default drawing

Keep the existing vertical box, title, fonts and arrows. Replace generic
details with the function and threshold **per key**, printed order (including
null placement), a [retention explanation](https://github.com/apache/datafusion/blob/f473f56dcbd4247c8c1ce38c42f674e1d58a5496/datafusion/physical-plan/src/sorts/partitioned_topk.rs#L50-L70)
and an `Emit:` line only if the field is present:

- `ROW_NUMBER ≤ 3 per shop` — at most 3 rows per shop.
- `RANK ≤ 3 per shop` — include boundary ties; more than 3 rows can qualify.
- `DENSE_RANK ≤ 2 per shop` — top 2 distinct order values, all ties.

Keep composite keys together and disambiguate duplicate names. Bound long
expressions and emitted field names. Preserve generic details when metadata
does not identify a supported ranking rule. Never fabricate an output column.
Keep zero and unknown stream counts distinct. In distributed plans apply the
same label to each task without adding network routes or multiplying counts.

## Implementation and verification after approval

- Own `src/generators/generators/partitioned-topk-node.generator.ts`,
  `src/generators/__tests__/operators/partitioned-topk-exec.test.ts` and
  `tests/{,distributed/}partitioned_topk_*.sql` with corresponding expected
  scenes. Register in `src/generators/excalidraw.generator.ts`, record the
  count contract in `src/analysis/partition-analysis.ts`, update catalog and
  changelog. No new public API, custom-generator changes or parser changes.
- Test all three functions, optional and long `emit`, multiple keys, empty
  order where applicable, unavailable metadata, wrong arity, zero/one/many
  streams, output columns and task-local counts. Verify existing SortExec
  diagrams are unchanged. Use [upstream examples](https://github.com/apache/datafusion/blob/f473f56dcbd4247c8c1ce38c42f674e1d58a5496/datafusion/sqllogictest/test_files/window_topn.slt)
  and sanitized distributed fixtures.

```sh
npx jest --coverage=false --runInBand partitioned-topk-exec
npx jest --coverage=false --runInBand tests/integration.test.ts -t partitioned_topk
node scripts/verify-distributed.cjs
```
