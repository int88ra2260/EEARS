'use strict';

const { composeEnrollmentRosterStudents } = require('../services/learningAnalytics/learningAnalyticsOverviewService');
const { narrowEnrollmentRoster } = require('../services/learningAnalytics/learningAnalyticsCohortService');
const { accumulateCohortCoverage } = require('../services/learningAnalytics/learningAnalyticsCohortServiceHelpers');

describe('enrollment roster population', () => {
  const roster = [
    { studentId: 'A1', grade: '大一', department: '外文系', college: '文學院' },
    { studentId: 'B1', grade: '2', department: '外文系', college: '文學院' },
    { studentId: 'C1', grade: '大三', department: '電機系', college: '工學院' },
  ];
  const analyticById = new Map([
    ['A1', { department: '舊系', college: '舊院', hasValidExam: true, isB2plus: true, bestCefr: 'B2', examCount: 1 }],
    ['C1', { department: '電機系', hasValidExam: false, isB2plus: false }],
  ]);

  it('keeps roster students who are missing from the snapshot in the denominator', () => {
    const students = composeEnrollmentRosterStudents({
      roster,
      analyticById,
      semesterId: '114-2',
      query: {},
    });
    expect(students).toHaveLength(3);
    expect(students.find((student) => student.studentId === 'A1')).toEqual(expect.objectContaining({
      department: '外文系',
      college: '文學院',
      hasValidExam: true,
      isB2plus: true,
      grade: '大一',
    }));
    expect(students.find((student) => student.studentId === 'B1')).toEqual(expect.objectContaining({
      hasValidExam: false,
      isB2plus: false,
      department: '外文系',
    }));

    const foreign = accumulateCohortCoverage(students, 'department').get('外文系');
    expect(foreign.students).toBe(2);
    expect(foreign.withExamCount).toBe(1);
    expect(foreign.students - foreign.withExamCount).toBe(1);
    expect(foreign.b2plusCount).toBe(1);
  });

  it('applies college and exam filters after the roster is the population', () => {
    const students = composeEnrollmentRosterStudents({
      roster,
      analyticById,
      semesterId: '114-2',
    });
    const literature = narrowEnrollmentRoster(students, { college: '文學院' });
    expect(literature.map((student) => student.studentId)).toEqual(['A1', 'B1']);
    const withExam = narrowEnrollmentRoster(students, { has_valid_exam: 'true' });
    expect(withExam.map((student) => student.studentId)).toEqual(['A1']);
  });
});
