import { convertPlanToExcalidraw } from '../../../index';
import { FONT_SIZES } from '../../constants';
import { textWidth } from '../../utils/adaptive-layout';
import { TestHelpers } from '../utils/test-helpers';

const lines = (plan: string): string[] =>
  TestHelpers.getDetailLines(convertPlanToExcalidraw(plan), 'MemUpdateExec');

// DataFusion 56.0.0 datafusion/sqllogictest/test_files/update.slt:35-36
const expressionUpdate = 'CooperativeExec\n  MemUpdateExec: set=[a=CAST(c@2 + CAST(1 AS Float64) ' +
  'AS Int32), b=CAST(a@0 AS Utf8View), c=c@2 + 1, d=CAST(b@1 AS Int32)]';

describe('ExcalidrawGenerator - MemUpdateExec', () => {
  it('lists one assignment per line, keeping nested = and CAST expressions', () => {
    expect(lines(expressionUpdate)).toEqual([
      'set=',
      'a=CAST(c + CAST(1 AS Float64) AS Int32)',
      'b=CAST(a AS Utf8View)',
      'c=c + 1',
      'd=CAST(b AS Int32)',
      'all rows (no predicate)',
    ]);
  });

  it('fits the widest assignment on one line', () => {
    const result = convertPlanToExcalidraw(expressionUpdate);
    const leaf = TestHelpers.getOperatorBox(result, 'MemUpdateExec');
    const details = TestHelpers.getDetailLines(result, 'MemUpdateExec');
    expect(details).toHaveLength(6);
    for (const line of details) {
      expect(textWidth(line, FONT_SIZES.DETAILS)).toBeLessThanOrEqual(leaf.width - 20);
    }
    expect(TestHelpers.getOperatorBox(result, 'CooperativeExec'))
      .toMatchObject({ x: leaf.x, width: leaf.width });
  });

  it('lists predicate conjuncts after the assignments when printed', () => {
    // datafusion-cli 56.0.0: EXPLAIN UPDATE t SET b = 'z' WHERE a > 1
    expect(lines('CooperativeExec\n  MemUpdateExec: set=[b=z], predicate=[a@0 > 1]'))
      .toEqual(['set=', 'b=z', 'predicate=', 'a > 1']);
    // datafusion-cli 56.0.0 prints string literals without quotes.
    expect(lines('MemUpdateExec: set=[a=CAST(CAST(a@0 AS Int64) + 1 AS Int32), ' +
      'b=concat(b@1, , done)], predicate=[a@0 > 1, b@1 != y]')).toEqual([
      'set=',
      'a=CAST(CAST(a AS Int64) + 1 AS Int32)',
      'b=concat(b, , done)',
      'predicate=',
      'a > 1',
      'b != y',
    ]);
  });

  it('wraps an overlong assignment without dropping any predicate line', () => {
    // datafusion-cli 56.0.0: UPDATE t SET b = CASE ... END WHERE a > 0 AND b IS NOT NULL
    // AND b <> 'q' AND a < 100
    const result = convertPlanToExcalidraw('CooperativeExec\n  MemUpdateExec: set=[b=CASE WHEN ' +
      'a@0 > 10 THEN concat(b@1, -big) WHEN a@0 > 0 THEN concat(b@1, -small) ELSE b@1 END], ' +
      'predicate=[a@0 > 0, b@1 IS NOT NULL, b@1 != q, a@0 < 100]');
    const details = TestHelpers.getDetailLines(result, 'MemUpdateExec');
    expect(details.slice(-5))
      .toEqual(['predicate=', 'a > 0', 'b IS NOT NULL', 'b != q', 'a < 100']);
    expect(details.slice(0, -5).join(' ')).toBe('set= b=CASE WHEN a > 10 THEN concat(b, -big) ' +
      'WHEN a > 0 THEN concat(b, -small) ELSE b END');
    expect(TestHelpers.getOperatorBox(result, 'MemUpdateExec').width).toBeLessThanOrEqual(520);
  });

  it('keeps a printed empty list instead of inventing items', () => {
    expect(lines('MemUpdateExec: set=[], predicate=[]')).toEqual(['set=[]', 'predicate=[]']);
  });

  it('emits exactly one count stream to its parent', () => {
    // update.slt:24-25 at 56.0.0
    const result = convertPlanToExcalidraw('CooperativeExec\n  MemUpdateExec: ' +
      'set=[a=CAST(1 AS Int32), b=CAST(2 AS Utf8View), c=3, d=CAST(NULL AS Int32)]');
    TestHelpers.assertHasArrows(result, 1);
    expect(TestHelpers.findElementByText(result.elements, 'count'))
      .toMatchObject({ containerId: null });
  });
});
