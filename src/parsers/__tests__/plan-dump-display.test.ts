import * as fs from 'fs';
import * as path from 'path';
import { findPlanDumpDisplayLine } from '../plan-dump-display';
import { PlanDocumentParser } from '../plan-document.parser';

// `dfd plan` output at datafusion-distributed f95c64b (plan_dump_display.rs snapshots).
const stageTree = [
  'DistributedExec',
  '│ stage_output_bytes=155.0 KB',
  '└─ Stage 2 (Coalesce) tasks=8 partitions=24',
  '   │ stage_output_bytes=155.0 KB',
  '   └─ Stage 1 (Broadcast) tasks=8 partitions=256',
  '        stage_output_bytes=8.3 KB',
  '        stage_output_bytes_q_error=1.00',
  '        estimated_output_bytes=1059.0 B',
].join('\n');
const bareStageTree = 'DistributedExec\n└─ Stage 2 (Coalesce) tasks=3 partitions=4\n   └─ Stage 1 (Shuffle) tasks=3 partitions=12';
const oneStage = [
  'Stage 2 (Coalesce) tasks=3 partitions=4',
  '└─ ProjectionExec: expr=[RainToday@0 as RainToday, count(Int64(1))@1 as count(*)]',
  '   └─ AggregateExec: mode=FinalPartitioned, gby=[RainToday@0 as RainToday], aggr=[count(Int64(1))]',
  '      └─ [Stage 1] => NetworkShuffleExec: output_partitions=4, input_tasks=3',
].join('\n');
const singleNode = [
  'ProjectionExec: expr=[RainToday@0 as RainToday, count(Int64(1))@1 as count(*)]',
  '└─ AggregateExec: mode=FinalPartitioned, gby=[RainToday@0 as RainToday], aggr=[count(Int64(1))]',
  '   └─ DataSourceExec: file_groups={3 groups}, projection=[RainToday], file_type=parquet',
].join('\n');
const totals = 'Totals\n  elapsed_compute=83.02ms\n  bytes_scanned=117.9 M';
// Paint in plan_dump_display.rs styles the same text when printing to a terminal or with FORCE_COLOR.
const colored = '\x1b[1;36mDistributedExec\x1b[0m\n\x1b[90m└─ \x1b[0m\x1b[1;36mStage 1\x1b[0m \x1b[35m(Coalesce)\x1b[0m ' +
  'tasks\x1b[90m=\x1b[0m\x1b[33m3\x1b[0m partitions\x1b[90m=\x1b[0m\x1b[33m12\x1b[0m';
const boxed = [
  '┌───── DistributedExec ── num_workers=3',
  '│ CoalescePartitionsExec',
  '│   [Stage 1] => NetworkCoalesceExec: output_partitions=8, input_tasks=4',
  '└──────────────────────────────────────────────────',
  '  ┌───── Stage 1 ── tasks=4, partitions=8 plan_added_at={0:1ms, 1:1ms, 2:1ms, 3:1ms}',
  '  │ DataSourceExec: file_groups={2 groups: [[a.parquet], [b.parquet]]}, file_type=parquet',
  '  └──────────────────────────────────────────────────',
].join('\n');

describe('dfd plan display text', () => {
  test.each([
    ['a stage tree with stage_* metrics', stageTree, 3],
    ['a stage tree without metrics', bareStageTree, 2],
    ['one stage selected with --stage', oneStage, 1],
    ['a single-node plan', singleNode, 2],
    ['query totals', totals, 1],
    ['colored terminal output', colored, 2],
  ])('finds the first display-only line in %s', (_, text, line) => {
    expect(findPlanDumpDisplayLine(text)?.line).toBe(line);
  });

  test.each([
    ['a boxed display_plan_ascii plan', boxed],
    ['a worker recording', '[Stage 3] => NetworkShuffleExec: output_partitions=4, input_tasks=2'],
    ['an indented plan', 'ProjectionExec: expr=[a@0 as a]\n  FilterExec: a@0 > 1\n    EmptyExec'],
    ['an EXPLAIN table', '| physical_plan | ProjectionExec: expr=[a@0 as a] |\n|               |   EmptyExec |'],
    ['tree-format box borders', '┌─────────────┐\n│ EmptyExec   │\n└─────────────┘'],
    ['branch text inside an operator', 'FilterExec: name@0 = \'└─ Stage 1 (Coalesce) tasks=1 partitions=1\'\n  EmptyExec'],
    ['metric-like text without a display layout', 'Totals\nelapsed_compute=1ms'],
  ])('does not flag %s', (_, text) => {
    expect(findPlanDumpDisplayLine(text)).toBeUndefined();
  });

  test.each([
    ['a stage tree', stageTree, 3, '└─ Stage 2 (Coalesce) tasks=8 partitions=24'],
    ['one stage', oneStage, 1, 'Stage 2 (Coalesce) tasks=3 partitions=4'],
    ['a single-node plan', singleNode, 2, '└─ AggregateExec: mode=FinalPartitioned'],
    ['query totals', totals, 1, 'Totals'],
    ['colored terminal output', colored, 2, '└─ Stage 1 (Coalesce) tasks=3 partitions=12'],
  ])('rejects %s with an error that names the line and the supported input', (_, text, line, shown) => {
    const parse = (): unknown => new PlanDocumentParser().parse(text);
    expect(parse).toThrow(`Line ${line} is \`dfd plan\` display text, not a physical plan: "${shown}`);
    expect(parse).toThrow('Convert the plan dump given to `dfd plan`');
  });

  test('keeps parsing display_plan_ascii, worker recordings and indented plans', () => {
    const parser = new PlanDocumentParser();
    expect(parser.parse(boxed).kind).toBe('distributed');
    expect(parser.parse('[Stage 3] => NetworkShuffleExec: output_partitions=4, input_tasks=2').kind).toBe('recorded');
    expect(parser.parse('ProjectionExec: expr=[a@0 as a]\n  EmptyExec').kind).toBe('single');
  });
});

describe('upstream dfd plan samples', () => {
  const directory = path.join(__dirname, '../../../tests/distributed/dfd-plan-text');
  const samples = fs.readdirSync(directory).filter((file) => file.endsWith('.txt')).sort();

  test('cover every display_plan_dump layout', () => {
    expect(samples).toEqual(['single-node.txt', 'stage-totals.txt', 'stage-tree-bare.txt', 'stage-tree-metrics.txt', 'stage-with-leaf.txt']);
  });

  test.each(samples)('%s is rejected instead of drawn', (file) => {
    const text = fs.readFileSync(path.join(directory, file), 'utf8');
    expect(findPlanDumpDisplayLine(text)).toBeDefined();
    expect(() => new PlanDocumentParser().parse(text)).toThrow('is `dfd plan` display text, not a physical plan');
  });
});
