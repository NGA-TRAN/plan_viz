# DataFusion 56 group clustering fixtures

Each `.sql` file is a saved physical EXPLAIN plan with a matching
`expected/<name>.excalidraw` drawing. The shared
[integration suite](../../integration.test.ts) compares the complete scenes.
[upstream-review.test.ts](../../upstream-review.test.ts) additionally checks that
each plan draws exactly like its DataFusion 55 equivalent apart from the printed
`group_clustering_mode` text. These are conversion regressions, not a claim that
plan-viz executes SQL or certifies every feature in the source revisions.

Run both kinds of checks:

```sh
npx jest --runInBand --coverage=false tests/integration.test.ts tests/upstream-review.test.ts
```

Inspect the rendered result before accepting a regenerated drawing. Follow the
[visual approval policy](../../../AGENTS.md#visualization-stability-and-user-approval)
for changes to these drawings.

## DataFusion source

Revision: 56.0.0, `7e7ae72a820e2bf87da1205b96639fba334ed2f7`.

These fixtures are physical plans from
[`group_by.slt`](https://github.com/apache/datafusion/blob/7e7ae72a820e2bf87da1205b96639fba334ed2f7/datafusion/sqllogictest/test_files/group_by.slt).
Only sqllogictest's line-number prefixes and `-` indentation markers are restored
to EXPLAIN's space indentation. DataFusion 55.3.0 prints the same plans with
`ordering_mode` in place of `group_clustering_mode`.

| Fixture | Upstream test and lines | DataFusion 55.3.0 equivalent |
| --- | --- | --- |
| `clustering-full.sql` | `test_source_sorted_groupby`, lines 2101–2103 | `ordering_mode=Sorted` |
| `clustering-partial.sql` | `test_source_sorted_groupby2`, lines 2132–2134 | `ordering_mode=PartiallySorted([1])` |

## Distributed source

Revision: `f95c64b80e0f41fa1fd66bafea3c3ee80b193255`, which uses DataFusion 56.

`sorted-direct.sql` is the plan snapshot of
`sorted_csv_aggregation_static_direct_shuffle` in
[`datafusion/distributed/tests/sorted_data_source.rs`](https://github.com/datafusion-contrib/datafusion-distributed/blob/f95c64b80e0f41fa1fd66bafea3c3ee80b193255/datafusion/distributed/tests/sorted_data_source.rs#L153-L168),
lines 153–168. As in the [2026-11-08 fixtures](../2026-11-08/README.md), only the
public fixture path prefix changes from `testdata/sorted_csv/` to `public_fixture/`;
upstream `<int>` byte-range placeholders are retained. The plan equals the
2026-11-08 `sorted-direct.sql` with `ordering_mode=Sorted` printed as
`group_clustering_mode=Full`.
