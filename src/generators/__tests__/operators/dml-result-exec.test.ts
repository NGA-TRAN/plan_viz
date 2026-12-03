import { convertPlanToExcalidraw } from '../../../index';
import { TestHelpers } from '../utils/test-helpers';

describe('ExcalidrawGenerator - DmlResultExec', () => {
  it('renders the DataFusion 55 result leaf with rows_affected and one count stream', () => {
    // DataFusion 55.3.0 datafusion/sqllogictest/test_files/delete.slt:38-39
    const result = convertPlanToExcalidraw('CooperativeExec\n  DmlResultExec: rows_affected=0');
    expect(TestHelpers.getDetailLines(result, 'DmlResultExec')).toEqual(['rows_affected=0']);
    TestHelpers.assertHasArrows(result, 1);
    expect(TestHelpers.findElementByText(result.elements, 'count'))
      .toMatchObject({ containerId: null });
  });
});
