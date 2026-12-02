/**
 * `dfd plan` prints a plan dump with datafusion-distributed's `display_plan_dump`: a tree of
 * stages, the nodes of one stage, or query totals, drawn with `├─`/`└─` branches and one metric
 * per line. None of these is a physical plan: the tree of stages has no operators, its `stage_*`
 * metrics are derived when displayed, and a stage shown alone omits the stages its network
 * boundaries read. Terminal output can carry ANSI styles.
 */
const ANSI_STYLE = /\x1b\[[0-9;]*m/g;
const STAGE_LABEL = /^[\s│]*(?:[├└]─ )?Stage \d+ \([A-Za-z]+\) tasks=\d+ partitions=\d+$/;
const BRANCH = /^[\s│]*[├└]─ \S/;
const TOTAL = /^ {2}[A-Za-z_]\w*=/;

export interface PlanDumpDisplayLine {
  /** 1-based line number. */
  line: number;
  /** The line without ANSI styles. */
  text: string;
}

/** Finds the first line that only `display_plan_dump` prints. */
export function findPlanDumpDisplayLine(text: string): PlanDumpDisplayLine | undefined {
  const lines = text.replace(ANSI_STYLE, '').split('\n').map((line) => line.trimEnd());
  const first = lines.findIndex((line) => line.trim());
  const index = lines[first] === 'Totals' && TOTAL.test(lines[first + 1] ?? '') ? first :
    lines.findIndex((line) => STAGE_LABEL.test(line) || BRANCH.test(line));
  return index < 0 ? undefined : { line: index + 1, text: lines[index].trim() };
}
