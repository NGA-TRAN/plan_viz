import type {
  ParseDiagnostic, ParseDiagnosticCode, PhysicalPlanNode, PlanMetric, PlanProperty, PlanWrapper, SourceSpan,
} from '../parser';
import { isBalanced, topLevelPositions } from './plan-text';

export class ParseFailure extends Error {
  constructor(readonly diagnostic: ParseDiagnostic) {
    super(diagnostic.message);
  }
}

export function reject(code: ParseDiagnosticCode, message: string, span: SourceSpan, relatedSpan?: SourceSpan): never {
  throw new ParseFailure({ code, message, span, ...(relatedSpan && { relatedSpan }) });
}

interface Token { text: string; span: SourceSpan }

/** Trim separators' padding, never the original node or offsets inside a value. */
function token(source: Token, from: number, to = source.text.length): Token {
  const raw = source.text.slice(from, to);
  const text = raw.trim();
  const start = source.span.start + from + raw.length - raw.trimStart().length;
  return { text, span: { line: source.span.line, start, end: start + text.length } };
}

function commaFields(source: Token, code: ParseDiagnosticCode): Token[] {
  const fields: Token[] = [];
  let from = 0;
  const commas = topLevelPositions(source.text).filter((i) => source.text[i] === ',');
  for (const end of [...commas, source.text.length]) {
    const field = token(source, from, end);
    if (!field.text) reject(code, 'Expected a field between delimiters.', field.span);
    fields.push(field);
    from = end + 1;
  }
  return fields;
}

const assignment = /^([A-Za-z_][\w.-]*)\s*=/;
const sortKeyEnd = /\s(?:ASC|DESC)(?: NULLS (?:FIRST|LAST))?$/;

function metricLabels(source: Token): PlanProperty[] {
  const names = new Set<string>();
  if (!source.text) return [];
  return commaFields(source, 'INVALID_METRICS').map(({ text, span }) => {
    const match = text.match(assignment);
    const rawValue = match && text.slice(match[0].length).trim();
    if (!match || !rawValue || names.has(match[1]) || topLevelPositions(rawValue).some((i) => rawValue[i] === '=')) {
      reject('INVALID_METRICS', 'Expected a unique label=value.', span);
    }
    names.add(match[1]);
    return { name: match[1], rawValue, span };
  });
}

function metrics(value: Token): PlanMetric[] {
  const { text, span } = value;
  if (!text.startsWith('[') || !text.endsWith(']') || topLevelPositions(text).length !== 1) {
    reject('INVALID_METRICS', 'Expected a single metrics=[...] list.', span);
  }
  const body = token(value, 1, -1);
  if (!body.text) return [];
  return commaFields(body, 'INVALID_METRICS').map((entry) => {
    const equals = topLevelPositions(entry.text).filter((i) => entry.text[i] === '=');
    if (equals.length !== 1 || entry.text.endsWith('=')) reject('INVALID_METRICS', 'Expected metric=value.', entry.span);
    const key = token(entry, 0, equals[0]);
    const rawValue = entry.text.slice(equals[0] + 1).trim();
    const brace = key.text.indexOf('{');
    const name = brace < 0 ? key.text : key.text.slice(0, brace).trimEnd();
    if (!/^[A-Za-z_][\w .-]*$/.test(name) ||
      (brace >= 0 && (!key.text.endsWith('}') || topLevelPositions(key.text.slice(brace)).length !== 1))) {
      reject('INVALID_METRICS', 'Invalid metric name or labels.', key.span);
    }
    const labels = brace < 0 ? [] : metricLabels(token(key, brace + 1, -1));
    return { name, labels, rawValue, span: entry.span };
  });
}

type Options = Pick<PhysicalPlanNode, 'properties' | 'metrics'>;

function checkValue(value: Token, isPredicate: boolean): void {
  const { text, span } = value;
  if (!text || /^[=,]/.test(text)) reject('INVALID_SYNTAX', 'Missing property name or value.', span);
  const positions = topLevelPositions(text);
  for (const p of positions) {
    if (text[p] === ';') reject('AMBIGUOUS_SYNTAX', 'Use commas between named options.', span);
    if (p && /\s/.test(text[p - 1]) && assignment.test(text.slice(p))) {
      // A second equality in a conjunct is not another option.
      const end = text.slice(0, p).trimEnd().length;
      if (/\b(?:AND|OR)$/i.test(text.slice(Math.max(0, end - 4), end))) continue;
      // The equality following a CASE expression is not an option named END.
      if (isPredicate && /^CASE\b/i.test(text) && /^END\s+=\s+\S/i.test(text.slice(p))) continue;
      reject('AMBIGUOUS_SYNTAX', 'Possible missing comma before a named option.', span);
    }
  }
  if ((text.startsWith('[') && positions.length > 1) || text.endsWith('|') || /^\d+\s+[A-Za-z_]/.test(text)) {
    reject('UNCONSUMED_INPUT', 'Unexpected text after a property value.', span);
  }
}

function parseOptions(source: Token, operator: string): Options {
  const properties: PlanProperty[] = [];
  const seen = new Map<string, SourceSpan>();
  let observations: PlanMetric[] | null = null;
  const fields = commaFields(source, 'INVALID_SYNTAX');
  const join = operator === 'HashJoinExec' || operator === 'SortMergeJoinExec';
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i];
    // FilterExec displays a positional predicate with spaced equality, unlike key=value options.
    const assignmentMatch = field.text.match(assignment) ??
      (join ? field.text.match(/^(NullsEqual): (?=true$)/) : null);
    const predicate = !i && operator === 'FilterExec' && assignmentMatch?.[1] !== 'metrics' &&
      /^[A-Za-z_][\w.-]*\s+=\s+/.test(field.text);
    const match = predicate ? null : assignmentMatch;
    const name = match?.[1] ?? null;
    // Preserve a printed flag verbatim, but share its duplicate key across both spellings.
    const nullAware = join && (field.text === 'null_aware' ||
      (operator === 'HashJoinExec' && /^null_aware\(value_keys=\d+\)$/.test(field.text)));
    if (!name && /^metrics(?:\s|\[|$)/.test(field.text)) {
      reject('INVALID_METRICS', 'Expected metrics=[...].', field.span);
    }
    if (!name && !nullAware && i > 0) reject('UNCONSUMED_INPUT', 'Expected a named option after the comma.', field.span);
    const repartitionOrder = operator === 'RepartitionExec' && name === 'sort_exprs' && sortKeyEnd.test(field.text);
    if (name === 'output_ordering' || repartitionOrder) {
      // Both displays can print a comma-separated ordering without outer brackets.
      while (i + 1 < fields.length && !assignment.test(fields[i + 1].text) &&
        sortKeyEnd.test(fields[i + 1].text)) {
        i++;
      }
    }
    const span = { ...field.span, end: fields[i].span.end };
    const value = token(source, field.span.start - source.span.start + (match?.[0].length ?? 0), span.end - source.span.start);
    const key = nullAware ? 'null_aware' : name;
    if (key) {
      const first = seen.get(key);
      if (first) reject('DUPLICATE_PROPERTY', `Duplicate property '${key}'.`, span, first);
      seen.set(key, span);
    }
    if (name === 'metrics') {
      observations = metrics(value);
      continue;
    }
    const positionalFilter = operator === 'FilterExec' && name === null;
    checkValue(value, positionalFilter || name === 'filter' || name === 'predicate');
    properties.push({ name, rawValue: value.text, span });
  }
  return { properties, metrics: observations };
}

type Operator = Pick<PhysicalPlanNode, 'operator' | 'wrappers' | 'properties' | 'metrics'>;
const headerPattern = /^([A-Za-z_]\w*(?:\[[^\[\]]+\])*)(?:\((.*)\))?$/;

export function parseStrictOperator(text: string, line: number, start: number): Operator {
  const span = { line, start, end: start + text.length };
  if (/^(?:[|│┌+#]|---|\[Stage\b|KLUv\/)/.test(text)) {
    reject('UNSUPPORTED_FORMAT', 'Expected raw single-node plan text, not an envelope or stage.', span);
  }
  if (!isBalanced(text)) reject('UNBALANCED_DELIMITER', 'Unbalanced quote or delimiter.', span);
  const wrappers: PlanWrapper[] = [];
  const source = { text, span };
  const separators = topLevelPositions(text).filter((i) => text[i] === ':' || text[i] === ',');
  let from = 0;
  for (let i = 0; ; i++) {
    const split = separators[i];
    const header = token(source, from, split);
    const match = header.text.match(headerPattern);
    if (!match) reject('UNCONSUMED_INPUT', 'Expected a physical operator header.', header.span);
    const [, operator, argumentsText] = match;
    if (/\[\s*\]/.test(operator) || (argumentsText !== undefined && !isBalanced(argumentsText))) {
      reject('INVALID_SYNTAX', 'Invalid operator qualifier or wrapper arguments.', header.span);
    }
    if (/^(?:Network|Distributed)\w*Exec\b/.test(operator)) {
      reject('UNSUPPORTED_FORMAT', 'Distributed operators are not supported.', header.span);
    }
    if (split === undefined) {
      if (argumentsText !== undefined) reject('INVALID_SYNTAX', 'Wrapper has no inner operator.', header.span);
      return { operator, wrappers, properties: [], metrics: null };
    }
    const colon = text[split] === ':';
    const next = separators[i + 1];
    const candidate = token(source, split + 1, next).text;
    const inner = text[next] === ':' ? !text.startsWith('//', next + 1) && headerPattern.test(candidate) :
      /^(?:[A-Za-z_]\w*Exec|SortMergeJoin)$/.test(candidate);
    if (colon && (argumentsText !== undefined || inner)) {
      if (wrappers.length >= 64) reject('LIMIT_EXCEEDED', 'More than 64 inline wrappers.', header.span);
      wrappers.push({ operator, ...(argumentsText !== undefined && { argumentsText }), rawText: header.text, span: header.span });
      from = split + 1;
      continue;
    }
    const payload = token(source, split + 1);
    if (argumentsText !== undefined || (!colon && !assignment.test(payload.text))) {
      reject('INVALID_SYNTAX', 'Expected an operator followed by options.', span);
    }
    return { operator, wrappers, ...parseOptions(payload, operator) };
  }
}
