/**
 * @jest-environment node
 */
const { mergeAnalyticsSemesterRows } = require('../services/englishTestAnalyticsSemesters');

describe('mergeAnalyticsSemesterRows', () => {
  it('keeps registration counts and adds score or attendance semesters with zero registrations', () => {
    const rows = mergeAnalyticsSemesterRows(
      [
        { semester: '115-1', count: 661 },
        { semester: '114-2', count: 87 },
      ],
      ['114-2', '114-1', '112-2', 'null', ''],
    );

    expect(rows).toEqual([
      { semester: '115-1', count: 661 },
      { semester: '114-2', count: 87 },
      { semester: '114-1', count: 0 },
      { semester: '112-2', count: 0 },
    ]);
  });
});
