# Upstream compatibility review log

Use [the maintenance workflow](UPSTREAM_MAINTENANCE.md) for each review. This log
tracks comparisons and follow-up work; the operator catalog/audit track supported
behavior. Add the newest review first.

## Current status

| Item                     | Status                                                                                                      |
| ------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Maintenance workflow     | Merged through [PR #77](https://github.com/NGA-TRAN/plan_viz/pull/77), 2026-11-08                           |
| Latest review            | 2027-01-01 strict parser corpus follow-up to the 0.1.36 release check |
| Follow-up implementation | [F4/F5 validated, including the approved TopK correction](upstream-reviews/2026-11-08-follow-up.md); merged through [PR #79](https://github.com/NGA-TRAN/plan_viz/pull/79) as `5f595c4`. [R8 default drawing, R10 targeted `dfd plan` error and R9 operators implemented](upstream-reviews/2026-12-01.md#follow-up-status), R9 in PRs #98–#100 with three related corrections in PRs #95–#97; R8 and R9 with approved previews |
| Next work                | Check physical root identity before a DataFusion 57 upgrade, and metric categories and ordered UNION placeholders before a Distributed upgrade. Retain the earlier range, grouping, minimal dump and R1–R8 follow-ups. |
| Next comparison baseline | DataFusion stable 56.1.0 (55.3.0 on the 55 branch), main `d3c357d36c0d046d6e5f10c73ae9fb518bf86a46`; Distributed release v6.0.0, main `b0274a0fc186af031772f7d7fcad92366e8885ba` |
| Audited support          | Operator catalog extended with Wave E, whose specs record DataFusion 56.0.0 `7e7ae72` (55.3.0 for `DmlResultExec`); Distributed `b32ee66e5f12227a5fe8e8444a022991da0758ea` pin retained |
| Vendored plan-dump format | `metrics.proto`, `plan_dump.zdict` (dictID 32769), and metric decompression/value formatting from `plan_dump_display.rs` synced from Distributed `2525d9ab35939f2d7e4bb330cb913f8c0ddc9133` (2026-11-21); layout intentionally follows `display_plan_ascii` (per-task maps in non-head stages, no derived `stage_*` metrics). Source provenance only, separate from audited support. Interpreting `2525d9a` dumps with the `distributed-b32ee66` export profile assumes decoded text format and metric semantics did not change between those revisions; verifying that delta is tracked as follow-up work. At Distributed main `f95c64b` (2026-12-01), `metrics.proto` and `plan_dump.zdict` are unchanged; only display expectations changed, adding a `num_workers` gauge. |
| Suggested cadence        | Monthly during active development, plus release/upgrade triggers; frequency still open                      |
| Scheduled automation     | None                                                                                                        |

## 2027-01-01 — strict parser corpus follow-up

Stable releases and Distributed main are unchanged since the check below.
The [additional DataFusion commit](https://github.com/apache/datafusion/compare/1ea581719c098678122986c09bdbf830f65d022c...d3c357d36c0d046d6e5f10c73ae9fb518bf86a46)
is toolchain cleanup. A broader check of existing printed syntax found gaps:

- [Hash joins](https://github.com/apache/datafusion/blob/f473f56dcbd4247c8c1ce38c42f674e1d58a5496/datafusion/physical-plan/src/joins/hash_join/exec.rs#L1420-L1456)
  print null handling outside `on` and `projection`. [Sort-merge joins on main](https://github.com/apache/datafusion/blob/d3c357d36c0d046d6e5f10c73ae9fb518bf86a46/datafusion/physical-plan/src/joins/sort_merge_join/exec.rs#L518-L525)
  also print `null_aware`. Preserve these as separate fields, unbracketed
  [repartition sort keys](https://github.com/apache/datafusion/blob/f473f56dcbd4247c8c1ce38c42f674e1d58a5496/datafusion/physical-plan/src/repartition/mod.rs#L1627-L1637)
  as one field, and [CASE equalities](https://github.com/apache/datafusion/blob/f473f56dcbd4247c8c1ce38c42f674e1d58a5496/datafusion/sqllogictest/test_files/projection_pushdown.slt#L1976-L1977)
  in predicates. See [regressions](../src/parsers/__tests__/strict-physical-plan.test.ts).
- Probe: extract consecutive numbered `01)` blocks rooted at an `Exec` or `Join`
  name in `datafusion/sqllogictest/test_files/**/*.slt`, replace indentation
  dashes with spaces, omit blocks containing `<slt:`. Rejections fell from
  47 to 0 of 1,334 blocks on 56.1.0 and 61 to 0 of 1,572 on `d3c357d`.
  Raw lines matched preorder traversal. Counts include repeated examples;
  no SQL execution, semantic validation or change in audited coverage.
- Visual follow-ups pending approval: keep null handling visible even after a
  [projected hash join](https://github.com/apache/datafusion/blob/f473f56dcbd4247c8c1ce38c42f674e1d58a5496/datafusion/sqllogictest/test_files/null_aware_anti_join.slt#L447);
  distinguish per-key ranking and ties in `PartitionedTopKExec` (window TopN
  [off on stable](https://github.com/apache/datafusion/blob/f473f56dcbd4247c8c1ce38c42f674e1d58a5496/datafusion/common/src/config.rs#L1668),
  [on upstream](https://github.com/apache/datafusion/blob/d3c357d36c0d046d6e5f10c73ae9fb518bf86a46/datafusion/common/src/config.rs#L1651)).
  Retain generic `AsyncFuncExec` and `PartialSortExec` rendering for now;
  conversion succeeded but does not establish partition contracts.

## 2027-01-01 — 0.1.36 release check

**Scope:** [strict single-node parsing](https://github.com/NGA-TRAN/plan_viz/pull/124).
No blocker found for the tested raw plan inputs. No change to the legacy
parser, drawings, audited revisions, metric profiles or dump decoder.

**Released:** DataFusion [56.1.0](https://github.com/apache/datafusion/blob/f473f56dcbd4247c8c1ce38c42f674e1d58a5496/dev/changelog/56.1.0.md)
was tagged December 28 and [listed for download December 29](https://github.com/apache/datafusion/commit/f8d4d59b150fff8086aad5555df2b44029145000).
The [56.0.0 to 56.1.0 diff](https://github.com/apache/datafusion/compare/56.0.0...56.1.0)
includes changed TopK/limit placement and exact reverse scans. Probed the
eight added `physical_plan DataSourceExec` lines in
[`sort_pushdown_exact_reverse.slt`](https://github.com/apache/datafusion/blob/f473f56dcbd4247c8c1ce38c42f674e1d58a5496/datafusion/sqllogictest/test_files/sort_pushdown_exact_reverse.slt)
and four added null-test filter/scan lines in
[`explain.slt`](https://github.com/apache/datafusion/blob/f473f56dcbd4247c8c1ce38c42f674e1d58a5496/datafusion/sqllogictest/test_files/explain.slt).
After removing test harness prefixes, all 12 parsed individually; reverse flags,
ordering and statistics remained separate raw fields. These are syntax probes,
not native execution or a new support claim. Distributed
[v6.0.0](https://github.com/datafusion-contrib/datafusion-distributed/releases/tag/v6.0.0)
(December 14) remains current.

**Unreleased changes since December 21:**

- [DataFusion main, 151 commits](https://github.com/apache/datafusion/compare/749a1c4bd0ca5332fae1730e9e34ab38a58d77c8...1ea581719c098678122986c09bdbf830f65d022c):
  the [57 upgrade guide](https://github.com/apache/datafusion/blob/1ea581719c098678122986c09bdbf830f65d022c/docs/source/library-user-guide/upgrading/index.md)
  keeps `OutputRequirementExec` visible to optimizer rules until the final
  planner check. Before upgrading Query Engine, compare observer scan paths to
  the printed final root for ordered queries, including a self-join. Do not
  strip a physical node in the parser. Keep historical `CoalesceBatchesExec`
  and `CrossJoinExec` inputs; [new cross joins](https://github.com/apache/datafusion/commit/7fa93afc)
  can print `NestedLoopJoinExec: join_type=Inner`.
- [R3](upstream-reviews/2026-11-09.md): check [shared aggregate output buffers](https://github.com/apache/datafusion/commit/ec723945)
  are counted once across slices and [coalescer spill metrics](https://github.com/apache/datafusion/commit/23569c36)
  distinguish absent from zero before changing measurement profiles.
- [Distributed main, 15 commits](https://github.com/datafusion-contrib/datafusion-distributed/compare/a2d8f8c3aa98c25f02d31e06539a0e1bbc4a8c47...b0274a0fc186af031772f7d7fcad92366e8885ba):
  [fragmentation](https://github.com/datafusion-contrib/datafusion-distributed/commit/2af9a201)
  changes boundary placement. Before updating the [audit](operators/distributed-datafusion.md),
  check collect-join stage counts and ensure zero-row memory placeholders for
  skipped ordered UNION children do not create active routes. The
  [7.0 upgrade notes](https://github.com/datafusion-contrib/datafusion-distributed/blob/b0274a0fc186af031772f7d7fcad92366e8885ba/docs/upgrade/7.0.0.md)
  and [metric schema change](https://github.com/datafusion-contrib/datafusion-distributed/commit/e283350e)
  introduce categorized byte counters (`Metric.category`, optional field 3).
  Compare old and new dumps for byte units, labels and task attribution before
  updating the decoder. No newer dumps were decoded in this review.

Resume from the comparison baselines above at the next release or upstream
format upgrade. The December follow-ups remain open.

## 2026-12-21 — 0.1.35 release check

**Scope:** [scan partition counts and in-memory labels](https://github.com/NGA-TRAN/plan_viz/pull/104).
No release blocker identified at the retained support baselines. This source
review adopts no new visuals, operator contracts, metric profiles or dump pins.

**Sources:** since December 16, [DataFusion main](https://github.com/apache/datafusion/compare/4e31e0d6b079b7fd9271584f16d3eb5236a4b229...749a1c4bd0ca5332fae1730e9e34ab38a58d77c8)
advanced 52 commits (173 paths) and [Distributed main](https://github.com/datafusion-contrib/datafusion-distributed/compare/296d4224644db48f71ecf90e5c869c931f9309a9...a2d8f8c3aa98c25f02d31e06539a0e1bbc4a8c47)
advanced 5 (23 paths). No new core tag or release: [DataFusion 56.0.0](https://github.com/apache/datafusion/blob/749a1c4bd0ca5332fae1730e9e34ab38a58d77c8/docs/source/download.md)
(November 22) and [Distributed v6.0.0](https://github.com/datafusion-contrib/datafusion-distributed/releases/tag/v6.0.0)
(December 14) remain current. The changes below are unreleased.

- **Scan counts:** four new [filter plans](https://github.com/apache/datafusion/blob/749a1c4bd0ca5332fae1730e9e34ab38a58d77c8/datafusion/sqllogictest/test_files/simplify_predicates.slt)
  print `partitions=1, partition_sizes=[0]`. This matches the release fix:
  [MemorySourceConfig](https://github.com/apache/datafusion/blob/749a1c4bd0ca5332fae1730e9e34ab38a58d77c8/datafusion/datasource/src/memory.rs)
  advertises one partition with zero batches, not zero streams.
- **Distributed ranges:** [task-local range scans](https://github.com/datafusion-contrib/datafusion-distributed/commit/8089c6dc1fbc8437901f4535919d4e507cc2156e)
  reuse `output_partitioning=Range(...)`. Before advancing the [audit](operators/distributed-datafusion.md),
  verify `partitioned_join.rs`: four ranges across three tasks give two slots
  each (middle task padded right, last padded left), six gathered; across five
  tasks the fifth is empty but counts. `NetworkCoalesceExec` retains capacity,
  not global range boundaries. [Resolver-free planning](https://github.com/datafusion-contrib/datafusion-distributed/commit/03629fe11b42a0c9099b4d07f53cc9da577311ad)
  can change task counts; do not infer workers. Work-unit feed encoding changes
  transport, not the plan-dump schema or dictionary.
- **Profile follow-up:** `equivalence_properties.slt` and `projection_pushdown.slt`
  show ordering proofs changing sort requirements without new syntax. For
  [R7](upstream-reviews/2026-11-12.md), compare plans with and without key
  constraints and keep variant-local constants local. For [R3](upstream-reviews/2026-11-09.md),
  distinguish [join index reservations](https://github.com/apache/datafusion/commit/b2b548a2764e521407283ef785f2d05f216d55b6)
  in `build_mem_used` from pool peaks. CLI request counting and Parquet pruning
  can change observed totals; no new metric reduction rule identified.

**Validation:** GitHub API tag/release and commit inventories, upgrade notes,
source diffs and saved expectations compared with local count rules. No
conversion, native execution, newer dump or visual validation in this review.
Resume from both main revisions above at the next release, relevant format
change or profile review. The December 16 grouping and dump gaps remain open.

## 2026-12-16 — 0.1.34 release check

**Scope:** [bracket-qualified names in single-tree metric views](https://github.com/NGA-TRAN/plan_viz/pull/102).
No blocker identified for the existing support scope. Keep the audit, metric
profiles and dump decoder pins unchanged. Reviewing main does not establish
support for unreleased features.

**Sources:** inventoried commits and inspected relevant source and fixture changes
since December 2. [DataFusion](https://github.com/apache/datafusion/compare/05b6de3e4729bdc01d81aae0261e580f6cc17723...4e31e0d6b079b7fd9271584f16d3eb5236a4b229)
advanced 166 commits (516 paths); no new core tag or release.
[Distributed](https://github.com/datafusion-contrib/datafusion-distributed/compare/cc6ad821eb764265367ae6b7bafd44256852a697...296d4224644db48f71ecf90e5c869c931f9309a9)
advanced 28 commits (139 paths). [v6.0.0](https://github.com/datafusion-contrib/datafusion-distributed/releases/tag/v6.0.0)
was published December 14 on the previously reviewed November 24 tag
`f20232f5a3ce0ccd724366339ef2466f87e94245`. The following main changes are unreleased.

- **Scan grouping:** [filter sort pushdown](https://github.com/apache/datafusion/commit/5e732eea197c7c4a043eefc90281bfe1819082cd)
  exposes another ungrouped scan detail in `dynamic_filter_pushdown_config.slt`.
  Four warnings versus three at baseline; text remained inside the panels.
  Check movement with the owning scan for this and `dynamic_row_group_pruning`,
  `parquet_struct_field_pruning` and `push_down_filter_parquet`. Require clean
  scene validation without relaxing checks or adopting unapproved layout changes.
- **Dump display:** [optional minimal/custom formats](https://github.com/datafusion-contrib/datafusion-distributed/commit/4103080eb8c5fcd00b40401fa54b1aefb5fb71ae)
  omit expressions. A synthetic boxed minimal example produced five unknown-count
  diagnostics. Test real full, minimal and custom dumps, including leaf variants;
  preserve explicit `Hash(N)`/`Range(N)` counts without inventing keys or order.
  `metrics.proto` and `plan_dump.zdict` still match the vendored source.
  [Metric-set bytes](https://github.com/datafusion-contrib/datafusion-distributed/commit/8669cf62289ef38b0148621831ecf4e80ed032e9)
  are a separate API, not a new dump envelope.
- **R3:** before updating profiles, test absent versus zero
  [repartition send times](https://github.com/apache/datafusion/commit/5afe8bef59aad7e7e2a0417a2ddb9430031a84b7),
  shared-buffer peak accounting, Iceberg `bytes_scanned` counter semantics on
  cancellation, sliced-view `output_bytes` and the absent receive-buffer gauge.
- **R4/R7:** pushdown and exact source splitting change plan shapes, not the
  operator grammar. Test local versus global fetch, null ordering, empty
  partitions and unknown bounds. Distributed task counts can change; logical
  routes still apply and do not count RPCs. Keep sampling estimates distinct
  from complete observations and missing worker metadata.

**Validation:** source probes at `2c1d5d2` (same production code as `165c456`)
converted 1,743 baseline and 1,776 head DataFusion SLT expectations without
conversion errors or diagnostics; 134 head expectations contain placeholders.
The scene warnings above are separate. All eight changed Distributed TPC-DS
snapshots at both revisions and six new integration snapshots converted without
diagnostics or non-finite geometry. No native execution, real newer dump or
visual acceptance. Resume from both main revisions above at the next release,
relevant format change or profile review.

## 2026-12-02 — 0.1.33 release check

**Trigger:** preparation of 0.1.33 with the six approved DataFusion 56
follow-ups: R9's `AsOfJoinExec`, in-memory DML results and materialized CTEs,
and corrections for `SortMergeJoinExec` projections, printed
`PiecewiseMergeJoin` and range partitioning, under the user-authorized release
process. The [2026-12-01 follow-up status](upstream-reviews/2026-12-01.md#follow-up-status)
records each item with its PR and corrects that review's `SortMergeJoinExec`
`projection` classification.

**Comparison:** no DataFusion or Distributed release or tag since the 0.1.32
check. DataFusion main advanced 14 commits from `0aa2005...` to `05b6de3...`
(December 2, 21:34:50 UTC); Distributed main advanced 2 commits from
`572407d...` to `cc6ad82...` (December 2, 17:38:20 UTC). All subjects were
inventoried, and every patch the API returned was scanned for display, metric
and expected-plan changes.

**Outcome:** no printed-format, operator or metric-export change. DataFusion's
changes cover proto and Substrait serialization, Parquet pruning and null
counts, window and group-by execution, hashing performance, casts, FFI,
deprecations and documentation; the plans added to `aggregate_utf8view_partial_emit.slt`,
`parquet_legacy_null_counts.slt` (including `EXPLAIN ANALYZE`) and `window.slt`
use existing operators and properties. Distributed's changes are Iceberg
row-group pruning with dynamic filters and gRPC error propagation, with no
plan-dump or display source change. R8's structural wording and R1–R7 remain
open.

**Validation:** subject inventory and patch scan through the GitHub API, plus
conversion of all 87 indent-format plan blocks in those three sqllogictest files
at `05b6de3` with the release build: no failure or diagnostic. No native
upstream execution, newer-revision dump or visual acceptance.

**Next trigger:** next release, relevant format/semantic change, or agreed
review, starting from the main revisions above.

## 2026-12-02 — 0.1.32 release check

**Trigger:** preparation of 0.1.32 with the comparison-cohort label, DataFusion
56 `group_clustering_mode` (R8) and `dfd plan` text (R10) fixes, under the
user-authorized release process.

**Comparison:** no DataFusion or Distributed release or tag since the
[2026-12-01 review](upstream-reviews/2026-12-01.md). DataFusion main advanced 14
commits from `5184bdd...` to `0aa2005...` (December 2, 12:36:06 UTC);
Distributed main advanced 6 commits from `f95c64b...` to `572407d...`
(December 2, 09:03:17 UTC). All subjects were inventoried. Patches were inspected
for the group-clustering memory accounting, partial-sort input ordering,
sort-pushdown fetch, Iceberg partition skipping and runtime-statistics changes.

**Outcome:** no printed-format, operator or metric-export change. The
group-clustering commit changes memory accounting only, and the only change to
Distributed's plan-dump code is an import path. The six physical plans added to
`sort_pushdown.slt` convert without diagnostics. R8's default drawing and R10
are implemented; R8's structural wording, R9 and R1–R7 remain open.

**Validation:** subject inventory and patch inspection through the GitHub API,
plus conversion of the new sqllogictest plans with the release build. No native
upstream execution, newer-revision dump or visual acceptance.

**Next trigger:** next release, relevant format/semantic change, or agreed
review, starting from the main revisions above.

## 2026-12-01 — plan-dump release compatibility check

**Trigger:** preparation of 0.1.31 with the opt-in plan-dump decoder from
[PR #88](https://github.com/NGA-TRAN/plan_viz/pull/88), under the
user-authorized release process.

**Comparison:** DataFusion published 55.3.0 (November 17) and 56.0.0
(November 22); main advanced 200 commits from `60e3d5c...` to `5184bdd...`,
beyond the API file limit, so the inventory used local blobless clones.
Distributed published v5.0.0 (November 23) and tagged v6.0.0 (November 24);
main advanced 33 commits / 125 paths from `a976e71...` to `f95c64b...`. The
[detailed source-backed review](upstream-reviews/2026-12-01.md) records exact
revisions and dispositions.

**Outcome:** no blocker identified at the retained support/profile baselines.
DataFusion 56 prints `group_clustering_mode` instead of `ordering_mode` on
`AggregateExec`, so its aggregates no longer receive plan-viz's pipeline label
(R8). 0.1.30 behaves the same way, and correcting it needs approved previews.
New DataFusion 56 operators render generically (R9). Upstream `dfd plan` text is
rejected, while encoded dumps are supported (R10). The vendored plan-dump schema
and dictionary are unchanged at Distributed main. R1–R7 remain open.

**Validation:** the pinned 20-operator inventory passes. All saved DataFusion
sqllogictest physical plans convert without failures, diagnostics or scene
issues at 55.2.0 (1,010), 55.3.0 (1,014), 56.0.0 (1,304) and main (1,466). The
Distributed corpus shows no regression between `a976e71` and `f95c64b`; its seven
new failures are all `dfd plan` text. These are saved-text probes: no native
upstream execution, newer-revision dump or visual acceptance. No rendering
change or expected scene is adopted by this review.

**Next trigger:** next release, R8 work, relevant format/semantic change, or
agreed review, starting from the exact main revisions above. Keep the
Distributed `b32ee66...` audit and recorded profiles unchanged until a scoped
upgrade.

## 2026-11-12 — palette-release compatibility check

**Trigger:** preparation of 0.1.30 after the approved palette changes, under the
user-authorized release process.

**Comparison:** DataFusion stable remains 55.2.0; main advanced 10 commits /
28 paths from `51960db...` to `60e3d5c...`. Distributed stable remains v4.0.0;
main advanced two commits / four paths from `cb6c9c4...` to `a976e71...`.
Both comparisons include complete file lists and patches without pagination.
The [detailed source-backed review](upstream-reviews/2026-11-12.md) records
exact revisions and dispositions.

**Outcome:** no blocker identified at the retained support/profile baselines.
New main behavior concerns partition-scoped constants/orderings, constant
metadata across network boundaries, unbounded null-aware join rejection and
sort memory handling. These do not advance the release's producer assumptions.
R7 records acceptance criteria for a future constant/order profile upgrade;
R1–R6 remain open.

**Validation:** the pinned 20-operator inventory and all 10 new complete upstream
aggregate/window saved-plan probes pass, including operator/property retention,
geometry/binding checks and exact legacy/optional-off scene equality. Native
upstream execution and visual acceptance of these scenes were not performed.
Package validation and publication are separate release gates. No upstream
profile, rendering change or expected scene is adopted by this review.

**Next trigger:** next release, relevant format/semantic change, or agreed review,
starting from the exact main revisions above. Keep the Distributed `b32ee66...`
audit and recorded profiles unchanged until a scoped upgrade.

## 2026-11-11 — optional-view release compatibility check

**Trigger:** the user authorized full validation, commit/push, feature PR, merge
and release of the approved optional metrics/structural views and sample inputs.

**Comparison:** DataFusion stable remains 55.2.0; main advanced 26 commits /
126 paths from `14b3edd...` to `51960db...`. Distributed stable remains v4.0.0;
main advanced five commits from `70869b0...` to `cb6c9c4...`. Its large crate move
required paginated per-commit inspection beyond the 300-file comparison cap.
The [detailed source-backed review](upstream-reviews/2026-11-11.md) records
exact ranges, dispositions and R4–R6 acceptance criteria.

**Outcome:** no blocker identified at the retained support/profile baselines.
New main semantics include exact reverse Parquet scans and incremental
aggregation on grouped, potentially unsorted input. They do not advance the
release's producer assumptions or justify new ordering/memory claims. Distributed
changes reorganize crates/tests and refactor dynamic-stage preparation; no changed
supported display, routing or metric-export contract was identified.

**Validation:** the pinned 20-operator inventory passes. All 11 new reverse-scan
physical-plan expectations pass conversion, property/node retention,
geometry/binding checks and exact legacy/optional-off scene equality. These are
saved-text probes; native upstream execution and visual acceptance of their
scenes were not performed. Full release/package/CI/publication checks are tracked
separately. No rendering changes or new expected scenes are adopted by this review.

**Next trigger:** next release, relevant format/semantic change, or agreed review,
starting from the exact main revisions above. Keep the Distributed `b32ee66...`
audit and recorded metric/operator profiles unchanged until a scoped upgrade.

## 2026-11-09 — patch-release compatibility check

**Trigger:** prepare a stable 0.1.28 checkpoint before implementing the optional
structural and metric features. [PR #80](https://github.com/NGA-TRAN/plan_viz/pull/80)
merged on November 8 as `b805c7d`; its merged-master CI passed. This release
preparation passed local review; the user authorized continuing through the
release PR, checks, merge and publication sequence.

**Comparison:** DataFusion's stable tag remains 55.2.0. Its main advanced by
7 commits / 35 files from `32dd1d2...` to `14b3edd...`. Distributed main advanced
by 2 commits / 9 files from `64a0a13...` to `70869b...`; its published release
remains v4.0.0. The audited support pin is unchanged.

**Outcome:** no blocking converter incompatibility found in the inspected
increment. Five changed upstream printed-plan examples converted with correct
empty-group/partition counts and expected aggregate/shuffle structure. Preserve
version-specific locality and memory qualifications for future F2/F3 work;
R1–R3 in the [detailed review](upstream-reviews/2026-11-09.md) record follow-ups.

**Validation:** clean build, lint and 71 suites / 933 tests passed, with every
coverage threshold exceeded. Local package inspection and packed CLI checks
passed. No new renderer behavior, expected scenes or upstream native execution.
Publication is tracked separately by the release PR, version tag and npm workflow;
the validation here records the local preparation checkpoint.

**Next trigger:** next release, relevant format change or agreed review, starting
from the exact main revisions above and stable DataFusion 55.2.0.

## 2026-11-08 — first compatibility triage

**Follow-up:** [PR #78](https://github.com/NGA-TRAN/plan_viz/pull/78) merged.
Subsequent [F4/F5 work](upstream-reviews/2026-11-08-follow-up.md) corrected corpus
classification, added nine compatibility regressions and passed 14 native upstream
tests. All 338 current-corpus/fixture scenes exported; representative visual
inspection found an existing TopK label overflow. The user approved its visual
correction, which is implemented and validated. The user subsequently authorized
committing, pushing and opening its implementation PR, followed by three coverage
improvements on a separate branch. The user merged PR #79 as `5f595c4` after
CI passed. The coverage follow-up passes 933 tests locally with five additional
expected drawings. The user approved local review and authorized its separate
commit, push and PR.
Distributed rendering and the audited support pin remain unchanged.
All nine upstream-review inputs also have matching expected drawings checked by
the shared integration runner, alongside the semantic assertions (F5-V2).
The paragraphs below preserve the original triage evidence and limits.

**Trigger:** user-requested first upstream review accompanying the documentation
push/PR/merge sequence. Documentation PR #77 passed CI and merged as `0e866f8`.

**Review status:** initial triage complete; follow-up implementation and broader
semantic/visual validation remain open. This is not a blanket claim of support
for every current upstream feature.

**Comparison:** DataFusion 55.1.0 → 55.2.0 (8 commits, 26 files), and Distributed
`b32ee66...` → `64a0a13...` (53 commits). Distributed's latest published release
is still 4.0.0; the inspected newer changes are on main. DataFusion main was
screened only for selected recent subjects, not exhaustively audited.

**Findings and follow-up:** see the
[detailed source-backed report](upstream-reviews/2026-11-08.md) and its
[F1–F6 acceptance criteria](upstream-reviews/2026-11-08.md#follow-up-work-and-acceptance-criteria).
The strongest implications concern metric export scope, stage/task metadata,
and version-specific structural rules. No broad visualization upgrade was
established as a prerequisite to feature design.

**Validation:** pinned 20-operator inventory passed; the new source inventory
has the same operator/source pairs. Current-source corpus conversion generated
344 scenes with geometry/binding checks; 16 rejected candidates were classified
as debug sketches, mixed output or a header-only fragment. Targeted probes
checked fetch labels, Iceberg partition/file distinctions and the missing
structured stage-metric field. Native engine execution and whole-corpus visual
review were not performed. Full evidence and limitations are in the report.

**Visual impact:** none. Future user-visible proposals still require
[current/proposed previews and user approval](../AGENTS.md#visualization-stability-and-user-approval).

**Next trigger:** use these findings in the feature designs; revisit upstream
on the next release, relevant format change, or agreed periodic review. Keep the
last inspected source range separate from the audited support pin.

## Review entry template

Copy this section for a new review and replace the placeholders. Record “none”
explicitly for no relevant findings; use “unverified” when access is incomplete.

### YYYY-MM-DD — review title

- **Trigger and scope:** monthly review, release preparation, or named change.
- **Review status:** in progress / complete / incomplete (with reason).
- **Source comparison:** project, previous inspected tag/commit, new tag/commit,
  release dates, and primary source links.
- **Validated support baseline:** revisions actually covered by plan-viz checks.
- **Visual impact:** unchanged, or links to current/proposed previews and the
  user's approval status for each proposed visual change.

| Upstream change and source | Impact on plan-viz                       | Disposition                                                                 | Follow-up / acceptance criterion                                   | Implementation status                              |
| -------------------------- | ---------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------- |
| Link and concrete change   | Affected format/operator/metric/contract | Already supported / update needed / investigate / deferred / not applicable | Local task/spec link and observable result, or reason for deferral | Pending / implemented and validated / not required |

- **Validation performed:** commands/results, fixtures, source revisions and
  visual review. Distinguish checks run from checks proposed.
- **Documentation/support updates:** links to changed catalog, audit, or guide.
- **Remaining questions or access gaps:** explicit missing evidence.
- **Next trigger and starting point:** date if agreed, release event, or task.
