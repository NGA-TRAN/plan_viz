import { convertPlanToExcalidraw } from '../../../index';
import { TestHelpers } from '../utils/test-helpers';

const lines = (plan: string): string[] =>
  TestHelpers.getDetailLines(convertPlanToExcalidraw(plan), 'MemDeleteExec');

describe('ExcalidrawGenerator - MemDeleteExec', () => {
  it('lists each predicate conjunct on its own line without column indices', () => {
    // DataFusion 56.0.0 datafusion/sqllogictest/test_files/delete.slt:38-39
    expect(lines('CooperativeExec\n  MemDeleteExec: predicate=[CAST(a@0 AS Int64) = 1, ' +
      'CAST(b@1 AS Int64) = 2, c@2 > CAST(3 AS Float64), CAST(d@3 AS Int64) != 4]')).toEqual([
      'predicate=',
      'CAST(a AS Int64) = 1',
      'CAST(b AS Int64) = 2',
      'c > CAST(3 AS Float64)',
      'CAST(d AS Int64) != 4',
    ]);
  });

  it('keeps literal conjuncts and never splits inside an expression', () => {
    // delete.slt:64-65 at 56.0.0, then a nested list printed by datafusion-cli 56.0.0
    expect(lines('MemDeleteExec: predicate=[CAST(a@0 AS Int64) = 1, 1 = 1, true]'))
      .toEqual(['predicate=', 'CAST(a AS Int64) = 1', '1 = 1', 'true']);
    expect(lines('MemDeleteExec: predicate=[a@0 IN (SET) ([1, 2]) OR b@1 IS NULL]'))
      .toEqual(['predicate=', 'a IN (SET) ([1, 2]) OR b IS NULL']);
  });

  it('bounds the box width and wraps an overlong conjunct without dropping text', () => {
    const conjunct = 'a@0 IN (SET) ([' + Array.from({ length: 30 }, (_, i) => i).join(', ') + '])';
    const result = convertPlanToExcalidraw(
      'CooperativeExec\n  MemDeleteExec: predicate=[' + conjunct + ', b@1 IS NULL]');
    expect(TestHelpers.getOperatorBox(result, 'MemDeleteExec').width).toBeLessThanOrEqual(520);
    const wrapped = TestHelpers.getDetailLines(result, 'MemDeleteExec');
    expect(wrapped.length).toBeGreaterThan(3);
    const expected = 'predicate=' + conjunct.replace('@0', '') + 'b IS NULL';
    expect(wrapped.join('').replace(/\s+/g, '')).toBe(expected.replace(/\s+/g, ''));
  });

  it.each([
    ['without metrics', 'MemDeleteExec'],
    ['with EXPLAIN ANALYZE metrics', 'MemDeleteExec, metrics=[]'],
  ])('states that a delete %s and no predicate affects all rows', (_case, line) => {
    // delete.slt:25-26 at 56.0.0; the metrics form is datafusion-cli 56.0.0 EXPLAIN ANALYZE output.
    expect(lines('CooperativeExec\n  ' + line)).toEqual(['all rows (no predicate)']);
  });

  it('emits exactly one unsorted count stream to its parent', () => {
    const result = convertPlanToExcalidraw('CooperativeExec\n  MemDeleteExec: predicate=[a@0 = 1]');
    TestHelpers.assertHasArrows(result, 1);
    const label = TestHelpers.findElementByText(result.elements, 'count');
    // The ordered-column color would mark a sorted output.
    expect(label).toMatchObject({ containerId: null, strokeColor: '#1e1e1e' });
    expect(label!.y).toBeLessThan(TestHelpers.getOperatorBox(result, 'MemDeleteExec').y);
  });
});
