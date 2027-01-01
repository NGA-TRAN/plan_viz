import { parsePhysicalPlanStrict, PhysicalPlanNode, SourceSpan } from '../../parser';

const tinyShop = [
  'ProjectionExec: expr=[id@0 as order_id, amount@1 as amount]',
  '  FilterExec: amount@1 >= 30',
  '    DataSourceExec: partitions=2, partition_sizes=[2, 1]',
];

function parse(text: string): PhysicalPlanNode {
  const result = parsePhysicalPlanStrict(text);
  expect(result.originalText).toBe(text);
  expect(result.diagnostics).toEqual([]);
  if (!result.ok) throw new Error(result.diagnostics[0].message);
  return result.root;
}

function paths(node: PhysicalPlanNode, path: number[] = []): [number[], string][] {
  return [[path, node.operator], ...node.children.flatMap((child, index) => paths(child, [...path, index]))];
}

describe('strict single-node physical plans', () => {
  it('keeps Tiny shop paths and positional predicates without inferring types', () => {
    const root = parse(tinyShop.join('\n'));
    expect(paths(root)).toEqual([[[], 'ProjectionExec'], [[0], 'FilterExec'], [[0, 0], 'DataSourceExec']]);
    const filter = root.children[0];
    expect(filter.properties).toMatchObject([{ name: null, rawValue: 'amount@1 >= 30' }]);
    expect(filter.children[0].properties).toMatchObject([
      { name: 'partitions', rawValue: '2' }, { name: 'partition_sizes', rawValue: '[2, 1]' },
    ]);
    expect(root.metrics).toBeNull();
    expect(root.wrappers).toEqual([]);
  });

  it('keeps self-join paths through repeated operators, inline wrappers and observations', () => {
    const plain = [
      'HashJoinExec: on=[(id@0, id@0)]',
      '  FilterExec: id@0 = 1',
      '    DataSourceExec: partitions=2',
      '  FilterExec: id@0 = 2',
      '    DataSourceExec: partitions=2',
    ];
    const measured = plain.map((line) => line + ', metrics=[]');
    measured[0] = 'TraceExec(note="a: b, c"): BudgetExec(n=1): ' + measured[0];
    measured[2] = '    GuardExec: DataSourceExec: partitions=2, metrics=[output_rows=0]';
    const root = parse(measured.join('\n'));
    expect(paths(root)).toEqual(paths(parse(plain.join('\n'))));
    expect(paths(root).filter(([, name]) => name === 'DataSourceExec')).toEqual([
      [[0, 0], 'DataSourceExec'], [[1, 0], 'DataSourceExec'],
    ]);
    expect(root.children.map((child) => child.properties[0].rawValue)).toEqual(['id@0 = 1', 'id@0 = 2']);
    expect(root.wrappers.map((w) => w.operator)).toEqual(['TraceExec', 'BudgetExec']);
    expect(root.wrappers[0].argumentsText).toBe('note="a: b, c"');
    expect(root.metrics).toEqual([]);
    expect(root.children[0].children[0].metrics?.[0].rawValue).toBe('0');
  });

  it('round trips absolute UTF-16 ranges in CRLF input including whitespace, labels and repeated metrics', () => {
    const line = '  GuardExec(note="🚲"): FutureExec: mode=Unknown, metrics=[time{partition=0, name="a,b"}=1µs, time{partition=1}=0ns]  ';
    const text = '\r\nRootExec\r\n\r\n' + line + '\r\n';
    const child = parse(text).children[0];
    const slice = (span: SourceSpan): string => {
      expect(span.line).toBe(4);
      return text.slice(span.start, span.end);
    };
    expect(child.rawText).toBe(line);
    expect(slice(child.span)).toBe(line);
    expect(child.level).toBe(1);
    expect(child.operator).toBe('FutureExec');
    expect(slice(child.wrappers[0].span)).toBe(child.wrappers[0].rawText);
    expect(child.properties.map((p) => slice(p.span))).toEqual(['mode=Unknown']);
    expect(child.metrics?.map((m) => slice(m.span))).toEqual(['time{partition=0, name="a,b"}=1µs', 'time{partition=1}=0ns']);
    expect(child.metrics?.[0].labels.map((p) => slice(p.span))).toEqual(['partition=0', 'name="a,b"']);
  });

  it('keeps nested and quoted expressions opaque, including repeated columns and metric-like text', () => {
    const expr = '[concat(lower(\'a,b\'\'s\'), "metrics=[x=1]") as id, id@0 as id, id@1 as id]';
    const predicate = 'lower(name@1) = \'a, mode=b\' AND id@0 = id@1';
    const root = parse(`ProjectionExec: expr=${expr}\n  FilterExec: ${predicate}, projection=[id@0, id@1]`);
    expect(root.properties).toMatchObject([{ name: 'expr', rawValue: expr }]);
    expect(root.metrics).toBeNull();
    expect(root.children[0].properties).toMatchObject([
      { name: null, rawValue: predicate }, { name: 'projection', rawValue: '[id@0, id@1]' },
    ]);
    expect(parse('FilterExec: predicate=id@0 = id@1, metrics=[]').properties[0].rawValue).toBe('id@0 = id@1');
    const equality = 'a@0 = b@1 AND enabled = true';
    expect(parse('FilterExec: ' + equality).properties).toMatchObject([{ name: null, rawValue: equality }]);
    expect(parse('FilterExec: status = true').properties).toMatchObject([{ name: null, rawValue: 'status = true' }]);
  });

  it('distinguishes nested wrapper arguments and qualified headers from option colons', () => {
    const root = parse('GuardExec: TraceExec(key=fn(1, "x:y")): VendorExec[custom]: url=https://host:1234, metrics=[]');
    expect(root.operator).toBe('VendorExec[custom]');
    expect(root.wrappers.map((w) => w.rawText)).toEqual(['GuardExec', 'TraceExec(key=fn(1, "x:y"))']);
    expect(root.properties).toMatchObject([{ name: 'url', rawValue: 'https://host:1234' }]);
    expect(paths(parse('DataSourceExec: partitions=2'))).toEqual([[[], 'DataSourceExec']]);
  });

  it('keeps the Bike share range ordering as one property before metrics', () => {
    const ordering = 'station_id@0 ASC, start_hour@1 ASC';
    const scan = `DataSourceExec: partitions=4, partition_sizes=[23, 18, 21, 20], output_ordering=${ordering}`;
    expect(parse(scan).properties[2].rawValue).toBe(ordering);
    expect(parse(scan + ', metrics=[]').properties).toEqual(parse(scan).properties);
    expect(parse('CoalescePartitionsExec, metrics=[output_rows=0]').metrics?.[0].rawValue).toBe('0');
    expect(parse('FilterExec: metrics = []').metrics).toEqual([]);
    expect(parse('MysteryLeaf: partitions=banana').properties[0].rawValue).toBe('banana');
  });

  it.each([
    ['HashJoinExec', 'null_aware', null, 'null_aware'],
    ['HashJoinExec', 'null_aware(value_keys=2)', null, 'null_aware(value_keys=2)'],
    ['HashJoinExec', 'NullsEqual: true', 'NullsEqual', 'true'],
    ['SortMergeJoinExec', 'null_aware', null, 'null_aware'],
    ['SortMergeJoinExec', 'NullsEqual: true', 'NullsEqual', 'true'],
  ])('keeps %s annotation %s separate from the projection and metrics', (operator, annotation, name, rawValue) => {
    const line = `${operator}: on=[(a@0, b@0)], projection=[a@0], ${annotation}`;
    const text = `RootExec\n  ${line}, metrics=[output_rows=0]\n    EmptyExec\n    EmptyExec`;
    const node = parse(text).children[0];
    expect(node.properties).toMatchObject([
      { name: 'on', rawValue: '[(a@0, b@0)]' }, { name: 'projection', rawValue: '[a@0]' },
      { name, rawValue },
    ]);
    const { start, end } = node.properties[2].span;
    expect(text.slice(start, end)).toBe(annotation);
    expect(node.metrics).toMatchObject([{ name: 'output_rows', rawValue: '0' }]);
    expect(node.children).toHaveLength(2);
    expect(parse(line).properties[2].rawValue).toBe(rawValue);
  });

  it('retains all unbracketed repartition sort keys in one source span', () => {
    const keys = 'x@0 ASC NULLS LAST,  date_trunc(\'day\', ts@1) DESC, y@2 ASC';
    const line = `RepartitionExec: preserve_order=true, sort_exprs=${keys}`;
    const node = parse(`${line}, metrics=[]`);
    expect(node.properties).toMatchObject([
      { name: 'preserve_order', rawValue: 'true' }, { name: 'sort_exprs', rawValue: keys },
    ]);
    const { start, end } = node.properties[1].span;
    expect(line.slice(start, end)).toBe(`sort_exprs=${keys}`);
    expect(node.metrics).toEqual([]);
    expect(parse(line).properties).toEqual(node.properties);
  });

  it('keeps a CASE equality in positional and named predicates', () => {
    const predicate = 'CASE WHEN x@0 IS NOT NULL THEN x@0 ELSE y@1 END = 1';
    expect(parse(`FilterExec: ${predicate}, projection=[x@0]`).properties[0])
      .toMatchObject({ name: null, rawValue: predicate });
    expect(parse(`NestedLoopJoinExec: join_type=Inner, filter=${predicate}`).properties[1])
      .toMatchObject({ name: 'filter', rawValue: predicate });
    const pushed = 'CASE WHEN get_field(s@0, a) IS NOT NULL THEN get_field(s@0, a) ELSE y@1 END = 1';
    const root = parse(`FilterExec: ${predicate}\n  DataSourceExec: file_type=parquet, predicate=${pushed}`);
    expect(root.children[0].properties[1]).toMatchObject({ name: 'predicate', rawValue: pushed });
  });

  it('keeps diagnostic spans in the original input after CRLF and blank lines', () => {
    const result = parsePhysicalPlanStrict('RootExec\r\n\r\n      ScanExec');
    expect(result.diagnostics[0]?.span).toEqual({ line: 3, start: 12, end: 18 });
  });

  it('points at both declarations of a duplicate key', () => {
    const text = 'DataSourceExec: partitions=1, partitions=2';
    const result = parsePhysicalPlanStrict(text);
    expect(result).toMatchObject({ ok: false, root: null, originalText: text, diagnostics: [{
      code: 'DUPLICATE_PROPERTY', span: { start: 30, end: 42, line: 1 }, relatedSpan: { start: 16, end: 28, line: 1 },
    }] });
  });

  it.each([
    ['', 'EMPTY_PLAN'],
    [' \n  ', 'EMPTY_PLAN'],
    ['DataSourceExec\nDataSourceExec', 'MULTIPLE_ROOTS'],
    ['ProjectionExec\n      DataSourceExec', 'INDENTATION_JUMP'],
    ['  DataSourceExec', 'INVALID_INDENTATION'],
    ['ProjectionExec\n   DataSourceExec', 'INVALID_INDENTATION'],
    ['ProjectionExec\n\tDataSourceExec', 'INVALID_INDENTATION'],
    ['DataSourceExec: partitions=2, partitions=2', 'DUPLICATE_PROPERTY'],
    ['DataSourceExec: partitions=2 partitions=3', 'AMBIGUOUS_SYNTAX'],
    ['DataSourceExec: partitions=2, stray', 'UNCONSUMED_INPUT'],
    ['DataSourceExec: partitions=2, null_aware', 'UNCONSUMED_INPUT'],
    ['HashJoinExec: on=[], null_aware(value_keys=x)', 'UNCONSUMED_INPUT'],
    ['HashJoinExec: on=[], null_aware, null_aware(value_keys=2)', 'DUPLICATE_PROPERTY'],
    ['HashJoinExec: on=[], NullsEqual: true, NullsEqual=true', 'DUPLICATE_PROPERTY'],
    ['HashJoinExec: on=[], NullsEqual: true trailing', 'UNCONSUMED_INPUT'],
    ['RepartitionExec: sort_exprs=x@0 ASC, stray', 'UNCONSUMED_INPUT'],
    ['RepartitionExec: sort_exprs=bad, y@1 ASC', 'UNCONSUMED_INPUT'],
    ['RepartitionExec: sort_exprs=, x@0 ASC', 'INVALID_SYNTAX'],
    ['RepartitionExec: sort_exprs=x@0 ASC, y@1 DESC, sort_exprs=z@2 ASC', 'DUPLICATE_PROPERTY'],
    ['FilterExec: CASE WHEN x@0 THEN y@1 END = 1 projection=[]', 'AMBIGUOUS_SYNTAX'],
    ['DataSourceExec: partitions=2 END = 1', 'AMBIGUOUS_SYNTAX'],
    ['DataSourceExec: partitions=1 extra', 'UNCONSUMED_INPUT'],
    ['DataSourceExec: partitions=1 |', 'UNCONSUMED_INPUT'],
    ['DataSourceExec: partitions=1;partitions=2', 'AMBIGUOUS_SYNTAX'],
    ['GuardExec(a)(b): EmptyExec', 'INVALID_SYNTAX'],
    ['GuardExec: WrapperExec[ ]: EmptyExec', 'INVALID_SYNTAX'],
    ['GuardExec: '.repeat(65) + 'EmptyExec', 'LIMIT_EXCEEDED'],
    ['ProjectionExec: expr=[x@0] trailing', 'UNCONSUMED_INPUT'],
    ['DataSourceExec: partitions=', 'INVALID_SYNTAX'],
    ['SortExec: expr=[x@0],', 'INVALID_SYNTAX'],
    ['SortExec: expr=[x@0), fetch=1', 'UNBALANCED_DELIMITER'],
    ['FilterExec: x@0 = "unfinished', 'UNBALANCED_DELIMITER'],
    ['EmptyExec, metrics=[rows=1, malformed]', 'INVALID_METRICS'],
    ['EmptyExec, metrics=[rows{partition}=0]', 'INVALID_METRICS'],
    ['EmptyExec, metrics=[rows{partition=0}{p=2}=1]', 'INVALID_METRICS'],
    ['EmptyExec, metrics=[rows{partition=0 p=2}=1]', 'INVALID_METRICS'],
    ['EmptyExec, metrics=[rows{p=0,p=1}=1]', 'INVALID_METRICS'],
    ['EmptyExec, metrics=[rows=]', 'INVALID_METRICS'],
    ['EmptyExec, metrics=[rows=1] junk', 'INVALID_METRICS'],
    ['EmptyExec: metrics==[]', 'INVALID_METRICS'],
    ['EmptyExec: metrics [rows=3]', 'INVALID_METRICS'],
    ['EmptyExec, metrics=[], metrics=[]', 'DUPLICATE_PROPERTY'],
    ['DataSourceExec: partitions==2', 'INVALID_SYNTAX'],
    ['DataSourceExec: partitions=1, metrics=[] extra=1', 'INVALID_METRICS'],
    ['EmptyExec\n  `', 'UNCONSUMED_INPUT'],
    ['EmptyExec\n  not an operator', 'UNCONSUMED_INPUT'],
    ['| physical_plan | EmptyExec |', 'UNSUPPORTED_FORMAT'],
    ['## section\nEmptyExec', 'UNSUPPORTED_FORMAT'],
    ['GuardExec: NetworkShuffleExec: id=2', 'UNSUPPORTED_FORMAT'],
    ['[Stage 1] => EmptyExec', 'UNSUPPORTED_FORMAT'],
  ])('rejects %j without a partial root', (text, code) => {
    const result = parsePhysicalPlanStrict(text);
    expect(result).toMatchObject({ ok: false, originalText: text, root: null, diagnostics: [{ code }] });
    expect(result.diagnostics[0]?.message).toBeTruthy();
  });

  it('bounds depth, node count, line length and total input before accepting a tree', () => {
    const deep = Array.from({ length: 258 }, (_, i) => '  '.repeat(i) + 'CustomExec');
    expect(paths(parse(deep.slice(0, -1).join('\n')))).toHaveLength(257);
    for (const text of [deep.join('\n'), 'UnionExec\n' + '  EmptyExec\n'.repeat(10000),
      'ScanExec: x=' + 'a'.repeat(65536), '\n'.repeat(1048577)]) {
      const result = parsePhysicalPlanStrict(text);
      expect(result.ok).toBe(false);
      expect(result.root).toBeNull();
      expect(result.diagnostics[0]?.code).toBe('LIMIT_EXCEEDED');
    }
  });
});
