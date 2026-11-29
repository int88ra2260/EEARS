'use strict';

function semesterSortKey(semester) {
  const value = String(semester || '').trim();
  const match = value.match(/^(\d+)-(\d+)$/);
  if (!match) return value;
  return `${match[1].padStart(4, '0')}-${match[2].padStart(2, '0')}`;
}

function cleanSemester(value) {
  const semester = String(value || '').trim();
  if (!semester || semester === 'null') return '';
  return semester;
}

/**
 * 報名筆數維持系統報名列數。沒有報名列、但有培力成績或出席的學期仍要出現在分析選單，筆數記 0。
 * @param {Array<{ semester?: string, count?: number }>} registrationRows
 * @param {string[]} extraSemesters
 * @returns {Array<{ semester: string, count: number }>}
 */
function mergeAnalyticsSemesterRows(registrationRows, extraSemesters) {
  const bySemester = new Map();
  (registrationRows || []).forEach((row) => {
    const semester = cleanSemester(row && row.semester);
    if (!semester) return;
    bySemester.set(semester, Number(row.count) || 0);
  });
  (extraSemesters || []).forEach((semester) => {
    const key = cleanSemester(semester);
    if (!key || bySemester.has(key)) return;
    bySemester.set(key, 0);
  });
  return [...bySemester.entries()]
    .map(([semester, count]) => ({ semester, count }))
    .sort((left, right) => semesterSortKey(right.semester).localeCompare(semesterSortKey(left.semester), 'en'));
}

module.exports = {
  mergeAnalyticsSemesterRows,
};
