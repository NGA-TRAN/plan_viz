# `dfd plan` display text

These inputs are unsupported on purpose. `dfd plan` prints a plan dump through
datafusion-distributed's `display_plan_dump`, whose layouts are not physical
plans: the default tree of stages has no operators, its `stage_*` metrics are
derived when displayed, and `--stage N` omits the stages a network boundary
reads. plan-viz converts the encoded dump instead. Tests assert that each sample
is rejected with a targeted error rather than drawn.

Each file is copied unchanged from datafusion-distributed
[`f95c64b`](https://github.com/datafusion-contrib/datafusion-distributed/tree/f95c64b80e0f41fa1fd66bafea3c3ee80b193255):

| File | Layout | Source |
| --- | --- | --- |
| `stage-tree-metrics.txt` | Tree of stages with `stage_*` metrics (`-m … --exact`) | `docs/source/advanced/09-plan-dumps.md`, lines 80–91 |
| `stage-tree-bare.txt` | Tree of stages without metrics | `datafusion/distributed/src/metrics/plan_dump/plan_dump_display.rs`, lines 699–701 |
| `stage-with-leaf.txt` | One stage (`--stage 1`) with `DistributedLeafExec` task variants | `plan_dump_display.rs`, lines 734–740 |
| `single-node.txt` | Plan without stages, shown as its nodes | `plan_dump_display.rs`, lines 681–685 |
| `stage-totals.txt` | Query totals (`--totals`) | `docs/source/advanced/09-plan-dumps.md`, lines 169–171 |
