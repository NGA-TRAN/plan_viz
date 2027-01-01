import { parseStrictOperator, ParseFailure, reject } from './parsers/strict-operator';

/** One-based line; half-open UTF-16 offsets in the unchanged input. */
export interface SourceSpan {
  line: number;
  start: number;
  end: number;
}

export interface PlanProperty {
  name: string | null;
  rawValue: string;
  span: SourceSpan;
}

export interface PlanWrapper {
  operator: string;
  argumentsText?: string;
  rawText: string;
  span: SourceSpan;
}

export interface PlanMetric {
  name: string;
  labels: readonly PlanProperty[];
  rawValue: string;
  span: SourceSpan;
}

export interface PhysicalPlanNode {
  operator: string;
  level: number;
  rawText: string;
  span: SourceSpan;
  properties: readonly PlanProperty[];
  wrappers: readonly PlanWrapper[];
  metrics: readonly PlanMetric[] | null;
  children: readonly PhysicalPlanNode[];
}

export type ParseDiagnosticCode =
  | 'EMPTY_PLAN' | 'MULTIPLE_ROOTS' | 'INVALID_INDENTATION' | 'INDENTATION_JUMP'
  | 'DUPLICATE_PROPERTY' | 'UNBALANCED_DELIMITER' | 'INVALID_SYNTAX'
  | 'AMBIGUOUS_SYNTAX' | 'INVALID_METRICS' | 'UNSUPPORTED_FORMAT'
  | 'UNCONSUMED_INPUT' | 'LIMIT_EXCEEDED';

export interface ParseDiagnostic {
  code: ParseDiagnosticCode;
  message: string;
  span: SourceSpan;
  relatedSpan?: SourceSpan;
}

export type StrictParseResult =
  | { ok: true; originalText: string; root: PhysicalPlanNode; diagnostics: readonly [] }
  | { ok: false; originalText: string; root: null; diagnostics: readonly [ParseDiagnostic, ...ParseDiagnostic[]] };

const MAX_INPUT = 1_048_576;
const MAX_LINE = 65_536;
const MAX_NODES = 10_000;
const MAX_LEVEL = 256;

/** Fail at the first invalid construct, without exposing the partially built tree. */
export function parsePhysicalPlanStrict(text: string): StrictParseResult {
  try {
    return { ok: true, originalText: text, root: parseTree(text), diagnostics: [] };
  } catch (error) {
    if (!(error instanceof ParseFailure)) throw error;
    return { ok: false, originalText: text, root: null, diagnostics: [error.diagnostic] };
  }
}

function parseTree(text: string): PhysicalPlanNode {
  const origin = { line: 1, start: 0, end: 0 };
  if (text.length > MAX_INPUT) reject('LIMIT_EXCEEDED', `Plan exceeds ${MAX_INPUT} UTF-16 units.`, origin);

  // Only indented operator lines extend the path; wrappers and observations never do.
  const childLists: PhysicalPlanNode[][] = [];
  let root: PhysicalPlanNode | undefined;
  let count = 0;
  let start = 0;
  for (let line = 1; start < text.length; line++) {
    const newline = text.indexOf('\n', start);
    let end = newline < 0 ? text.length : newline;
    if (newline >= 0 && text[end - 1] === '\r') end--;
    const span = { line, start, end };
    if (end - start > MAX_LINE) reject('LIMIT_EXCEEDED', `Line exceeds ${MAX_LINE} UTF-16 units.`, span);
    const rawText = text.slice(start, end);
    start = newline < 0 ? text.length : newline + 1;
    if (/[\r\u2028\u2029]/.test(rawText)) reject('UNSUPPORTED_FORMAT', 'Use LF or CRLF line endings.', span);
    if (!rawText.trim()) continue;

    const indent = rawText.length - rawText.trimStart().length;
    const level = indent / 2;
    const prefix = { ...span, end: span.start + indent };
    if (/[^ ]/.test(rawText.slice(0, indent)) || indent % 2 || (!root && level !== 0)) {
      reject('INVALID_INDENTATION', 'Start at level zero and indent with two spaces per level.', prefix);
    }
    if (level > MAX_LEVEL) reject('LIMIT_EXCEEDED', `Plan exceeds level ${MAX_LEVEL}.`, prefix);
    count++;
    if (count > MAX_NODES) reject('LIMIT_EXCEEDED', `Plan exceeds ${MAX_NODES} operators.`, span);
    if (level > childLists.length) reject('INDENTATION_JUMP', `Missing parent at level ${level - 1}.`, prefix);
    const fields = parseStrictOperator(rawText.slice(indent), span.line, prefix.end);
    if (root && !level) reject('MULTIPLE_ROOTS', 'Expected exactly one physical root.', span, root.span);
    const children: PhysicalPlanNode[] = [];
    const node = { ...fields, rawText, span, level, children };
    childLists.length = level;
    if (level) childLists[level - 1].push(node);
    else root = node;
    childLists.push(children);
  }
  if (!root) reject('EMPTY_PLAN', 'Expected a physical plan.', origin);
  return root;
}
