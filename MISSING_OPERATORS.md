# Missing DataFusion physical plan operators

This file is a short pointer. The living catalog and per-operator specs are
in [`docs/operators/`](./docs/operators/README.md).

Compared against **datafusion-physical-plan 55.1.0**, plus the DataFusion 56.0.0
operators in Wave E.

## Implemented (40)

DataSourceExec, FilterExec, CoalesceBatchesExec, CoalescePartitionsExec,
RepartitionExec, AggregateExec, ProjectionExec, SortExec,
SortPreservingMergeExec, HashJoinExec, SortMergeJoin / SortMergeJoinExec,
UnionExec, LocalLimitExec, GlobalLimitExec, CrossJoinExec, WindowAggExec,
BoundedWindowAggExec, NestedLoopJoinExec, UnnestExec, SymmetricHashJoinExec,
PiecewiseMergeJoin / PiecewiseMergeJoinExec, AsOfJoinExec, InterleaveExec,
AnalyzeExec, EmptyExec,
PlaceholderRowExec, LazyMemoryExec / ValuesExec, ExplainExec,
StreamingTableExec, WorkTableExec, MemDeleteExec, MemUpdateExec,
DmlResultExec, BufferExec, CooperativeExec,
DataSinkExec / FileSinkExec, RecursiveQueryExec, ScalarSubqueryExec,
MaterializedCteExec, MaterializedCteScanExec.

## Distributed DataFusion

The source tree supports distributed stage/task diagrams, gather and grouped gather, broadcast, direct/two-phase shuffle, and task-specific UNION. See the [source-backed operator audit](docs/operators/distributed-datafusion.md) and its machine-readable inventory for the 20 current upstream implementations, legacy isolation support, and metadata limitations. Distributed support starts with v0.1.25.

## Implemented operator specifications

**Wave A (implemented):** [WindowAggExec](docs/operators/window-agg-exec.md),
[BoundedWindowAggExec](docs/operators/bounded-window-agg-exec.md),
[NestedLoopJoinExec](docs/operators/nested-loop-join-exec.md),
[UnnestExec](docs/operators/unnest-exec.md)

**Wave B (implemented):** [SymmetricHashJoinExec](docs/operators/symmetric-hash-join-exec.md),
[PiecewiseMergeJoin / PiecewiseMergeJoinExec](docs/operators/piecewise-merge-join-exec.md),
[InterleaveExec](docs/operators/interleave-exec.md)

**Wave C (implemented):** [AnalyzeExec](docs/operators/analyze-exec.md),
[EmptyExec](docs/operators/empty-exec.md),
[PlaceholderRowExec](docs/operators/placeholder-row-exec.md),
[LazyMemoryExec](docs/operators/lazy-memory-exec.md)

**Wave D (implemented):** [ExplainExec](docs/operators/explain-exec.md),
[StreamingTableExec](docs/operators/streaming-table-exec.md),
[WorkTableExec](docs/operators/work-table-exec.md),
[BufferExec](docs/operators/buffer-exec.md),
[CooperativeExec](docs/operators/cooperative-exec.md),
[DataSinkExec](docs/operators/data-sink-exec.md),
[RecursiveQueryExec](docs/operators/recursive-query-exec.md),
[ScalarSubqueryExec](docs/operators/scalar-subquery-exec.md)

**Wave E (implemented, DataFusion 56):** [AsOfJoinExec](docs/operators/as-of-join-exec.md),
[MemDeleteExec](docs/operators/mem-delete-exec.md),
[MemUpdateExec](docs/operators/mem-update-exec.md),
[DmlResultExec](docs/operators/dml-result-exec.md),
[MaterializedCteExec](docs/operators/materialized-cte-exec.md),
[MaterializedCteScanExec](docs/operators/materialized-cte-scan-exec.md)

## Not real physical operators

`IntersectExec` / `ExceptExec` are rewritten to `HashJoinExec` (LeftSemi /
LeftAnti). `TopKExec` is `SortExec` + `fetch`. `ParquetExec` / `CsvExec` /
`JsonExec` folded into `DataSourceExec`. `DistinctExec` is `AggregateExec`.
`ValuesExec` is registered to the `LazyMemoryExec` renderer. Custom ops use
`customGenerators` (v0.1.15).

## Remaining scope

All five implementation waves listed above are complete. This is not an exhaustive inventory of every DataFusion extension. Unknown names may use structural inference or a neutral box; known local rendering does not imply a complete distributed count contract. Abbreviated plans and worker-only recordings can retain unknown counts or routes.

## Workflow

See [docs/operators/WORKFLOW.md](docs/operators/WORKFLOW.md). Do not use
generic Spec Kit for one-operator additions.
