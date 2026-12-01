# Plan-dump fixtures

Each case holds a base64 `input.dump` in the `datafusion-distributed` plan-dump
format (a protobuf `StageDump` compressed with zstd and `plan_dump.zdict`,
dictID 32769), a `case.json` listing the rendered views, and one expected scene
per view under `expected/`. `tests/plan-dump.test.ts` checks every case.

| Case | Source | Notes |
| --- | --- | --- |
| `single-node` | Synthetic `StageDump`, compressed with `zstd -6 -D plan_dump.zdict` and verified with the upstream `dfd plan` CLI | One stage. Same input as `SINGLE_NODE_DUMP` in the parser unit tests. |
| `distributed` | Synthetic, produced the same way | Three tasks shuffle into two; one task leaves `elapsed_compute` unrecorded. Same input as `DISTRIBUTED_DUMP` in the parser unit tests. |
| `upstream-tpcds-q78` | Real `generate_plan_dump` output for public TPC-DS query 78, contributed in [#88](https://github.com/NGA-TRAN/plan_viz/pull/88) | Twelve stages with one task each. The dump format elides file lists, so it contains no paths or hosts. The producing upstream revision was not recorded. `expected/plan.txt` is the decoded text. |

The vendored format revision is recorded in
[the upstream review log](../../docs/UPSTREAM_REVIEW_LOG.md).
