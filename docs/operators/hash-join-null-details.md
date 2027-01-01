# HashJoinExec: null handling

Status: **Proposed** · P1 · two children · default single-node and distributed diagrams.
Requires [visual approval](../../AGENTS.md#visualization-stability-and-user-approval).

## EXPLAIN contract

DataFusion 56.1.0 [prints null handling separately from the join keys and projection](https://github.com/apache/datafusion/blob/f473f56dcbd4247c8c1ce38c42f674e1d58a5496/datafusion/physical-plan/src/joins/hash_join/exec.rs#L1420-L1456).
For example, adapted from the [multi-key anti join](https://github.com/apache/datafusion/blob/f473f56dcbd4247c8c1ce38c42f674e1d58a5496/datafusion/sqllogictest/test_files/null_aware_anti_join.slt#L447):

```text
HashJoinExec: mode=CollectLeft, join_type=RightAnti, on=[(x@0, a@1), (y@1, b@2)], projection=[k@0, a@1, b@2], null_aware(value_keys=2)
  DataSourceExec: partitions=1
  DataSourceExec: partitions=2
```

The existing conversion path can append the marker to the preceding value.
At a root with no outgoing projection label, the marker can disappear.
`NullsEqual: true` describes matching null keys; `null_aware` describes
null-aware anti-join behavior. Neither implies the other.

## Proposed default drawing

- Show the exact printed `null_aware`, `null_aware(value_keys=N)` or
  `NullsEqual: true` on a dedicated line below the join keys. Keep it visible
  when other details wrap. Grow the box only when needed.
- Remove the marker from displayed keys and projection labels. Recognize only
  complete top-level fields, never literals, nested expressions or metrics.
  Omission is not an instruction to print `false`.
- Preserve the existing build/probe order, hash tables, stream counts, arrow
  bindings and per-task labels. No new children, routes or partition inference.
  Keep unannotated scenes identical. This scope excludes sort-merge joins,
  the public parser contracts and simulation semantics.

## Implementation and verification after approval

Use the existing `src/generators/generators/hash-join-node.generator.ts`,
the shared plan-text scanner and the projection label path. Keep public legacy
properties intact. Test in `src/generators/__tests__/operators/hash-join-exec.test.ts`
and `tests/{,distributed/}hash_join_null_*.sql` with matching expected scenes.
Cover projected and unprojected roots, nested joins, long keys, quoted marker
text, absent flags, inline metrics and repeated worker tasks. Verify each
marker appears once per annotated node, including under a parent projection.

```sh
npx jest --coverage=false --runInBand hash-join-exec
npx jest --coverage=false --runInBand tests/integration.test.ts -t hash_join_null
node scripts/verify-distributed.cjs
```
