/**
 * @jest-environment node
 */
const { buildExamFactors } = require('../services/bestepExamFactorService');

function registration(overrides) {
  return {
    studentId: 'S1',
    semester: '114-2',
    status: 'success',
    examType: 'LRSW',
    grade: '',
    department: '',
    ...overrides,
  };
}

function score(overrides) {
  return {
    studentId: 'S1',
    semester: '114-2',
    listeningScore: 100,
    readingScore: null,
    speakingScore: null,
    writingScore: null,
    listeningLevel: 'B1',
    readingLevel: null,
    speakingLevel: null,
    writingLevel: null,
    ...overrides,
  };
}

function listeningAttempts(levels) {
  return levels.map((level, index) => score({
    studentId: `S${index + 1}`,
    listeningScore: 80 + index,
    listeningLevel: level,
  }));
}

describe('buildExamFactors', () => {
  it('asks for one semester and skips a sitting with no scores', () => {
    expect(buildExamFactors({ semester: 'all' }).status).toBe('needs_single_semester');
    expect(buildExamFactors({
      semester: '114-2',
      registrations: [registration()],
    }).status).toBe('no_import');
  });

  it('groups this sitting by the latest earlier CEFR of the same skill', () => {
    const result = buildExamFactors({
      semester: '114-2',
      registrations: [
        registration({ studentId: 'OLD' }),
        registration({ studentId: 'NEW' }),
        registration({ studentId: 'NONE' }),
      ],
      scores: [
        score({ studentId: 'OLD', semester: '112-2', listeningScore: 40, listeningLevel: 'A2' }),
        score({ studentId: 'OLD', semester: '113-2', listeningScore: 70, listeningLevel: 'B1+' }),
        score({ studentId: 'OLD', semester: '114-2', listeningScore: 110, listeningLevel: 'B2' }),
        score({ studentId: 'NEW', semester: '113-1', listeningScore: 90, listeningLevel: 'B2' }),
        score({ studentId: 'NEW', semester: '114-2', listeningScore: 120, listeningLevel: 'B2+' }),
        score({ studentId: 'NONE', semester: '114-2', listeningScore: 50, listeningLevel: 'A2' }),
        score({ studentId: 'OLD', semester: '113-2', readingScore: 10, readingLevel: 'A1', listeningScore: null, listeningLevel: null }),
      ],
    });

    const prior = result.skills.listening.factors.priorLevel;
    expect(prior.groups.map((group) => [group.label, group.count, group.meanScore])).toEqual([
      ['B1+', 1, null],
      ['B2', 1, null],
      ['沒有先前同科成績', 1, null],
    ]);
    expect(prior.labeledCount).toBe(2);
    expect(prior.unlabeledCount).toBe(1);
    expect(result.skills.listening.examineeCount).toBe(3);
    expect(result.skills.listening.meanScore).toBeNull();
  });

  it('keeps a zero score without CEFR out of the comparison', () => {
    const result = buildExamFactors({
      semester: '113-1',
      registrations: [],
      scores: [
        score({ studentId: 'ABSENT', semester: '113-1', listeningScore: 0, listeningLevel: '' }),
        score({ studentId: 'SAT', semester: '113-1', listeningScore: 88, listeningLevel: 'B1' }),
      ],
    });
    const listening = result.skills.listening;
    expect(listening.excludedUnanswered).toBe(1);
    expect(listening.examineeCount).toBe(1);
    expect(listening.factors.priorLevel.groups).toEqual([
      expect.objectContaining({ label: '沒有先前同科成績', count: 1 }),
    ]);
    expect(result.skills.reading.examineeCount).toBe(0);
  });

  it('shows the mean once a group reaches five people', () => {
    const result = buildExamFactors({
      semester: '112-2',
      scores: listeningAttempts(['B2', 'B2', 'B2', 'B1', 'A2']).map((row) => ({
        ...row,
        semester: '112-2',
      })),
      classMemberships: listeningAttempts(['B2', 'B2', 'B2', 'B1', 'A2']).map((row, index) => ({
        studentId: row.studentId,
        semester: '112-2',
        grade: index < 4 ? 2 : 3,
        department: '資訊工程學系',
      })),
    });
    const listening = result.skills.listening;
    expect(listening.examineeCount).toBe(5);
    expect(listening.meanScore).toBe(82);
    expect(listening.b2OrAboveCount).toBe(3);
    expect(listening.factors.grade.groups).toEqual([
      expect.objectContaining({ label: '二年級', count: 4, meanScore: null, suppressed: true }),
      expect.objectContaining({ label: '三年級', count: 1, suppressed: true }),
    ]);
    expect(listening.factors.department.groups[0]).toEqual(expect.objectContaining({
      label: '資訊工程學系',
      count: 5,
      meanScore: 82,
      b2OrAboveCount: 3,
      suppressed: false,
    }));
  });

  it('prefers the registration grade and falls through when class rows disagree', () => {
    const result = buildExamFactors({
      semester: '114-2',
      registrations: [
        registration({ studentId: 'FORM', grade: '一年級', department: '化學系' }),
        registration({ studentId: 'CLASSY', grade: '', department: '' }),
        registration({ studentId: 'PENDING', status: 'pending', grade: '二年級', department: '社會學系' }),
      ],
      scores: [
        score({ studentId: 'FORM', listeningScore: 70, listeningLevel: 'B1' }),
        score({ studentId: 'CLASSY', listeningScore: 95, listeningLevel: 'B2' }),
        score({ studentId: 'PENDING', listeningScore: 60, listeningLevel: 'A2' }),
      ],
      classMemberships: [
        { studentId: 'FORM', semester: '114-2', grade: 4, department: '錯誤系' },
        { studentId: 'CLASSY', semester: '114-2', grade: 1, department: '物理學系' },
        { studentId: 'CLASSY', semester: '114-2', grade: 4, department: '音樂學系' },
      ],
      students: [
        { studentId: 'CLASSY', grade: 3, departmentName: '海洋科學系' },
      ],
    });
    const groups = result.skills.listening.factors.grade.groups;
    const departments = result.skills.listening.factors.department.groups;
    expect(groups.map((group) => group.label).sort()).toEqual(['一年級', '三年級', '二年級']);
    expect(departments.map((group) => group.label).sort()).toEqual(['化學系', '海洋科學系', '社會學系']);
  });

  it('does not call everyone unenrolled when the semester has no course import', () => {
    const result = buildExamFactors({
      semester: '112-2',
      scores: [score({ semester: '112-2', listeningScore: 60, listeningLevel: 'A2+' })],
      enrollments: [],
    });
    expect(result.skills.listening.factors.course).toEqual(expect.objectContaining({
      status: 'no_import',
      groups: [],
    }));
  });

  it('treats a withdrawn enrollment as not taking a course', () => {
    const result = buildExamFactors({
      semester: '114-1',
      scores: [
        score({ studentId: 'IN', semester: '114-1', listeningScore: 100, listeningLevel: 'B2' }),
        score({ studentId: 'OUT', semester: '114-1', listeningScore: 40, listeningLevel: 'A2' }),
        score({ studentId: 'DROP', semester: '114-1', listeningScore: 50, listeningLevel: 'A2+' }),
      ],
      enrollments: [
        { studentId: 'IN', enrollmentStatus: 'enrolled' },
        { studentId: 'DROP', enrollmentStatus: 'withdrawn' },
        { studentId: 'OUT', enrollmentStatus: 'withdrawn' },
        { studentId: 'DROP', enrollmentStatus: 'completed' },
      ],
    });
    const course = result.skills.listening.factors.course;
    expect(course.status).toBe('ready');
    expect(course.groups.map((group) => [group.label, group.count])).toEqual([
      ['有修課', 2],
      ['沒有修課', 1],
    ]);
  });

  it('leaves a 115-1 score out when registration did not succeed', () => {
    const result = buildExamFactors({
      semester: '115-1',
      registrations: [registration({ studentId: 'WAIT', semester: '115-1', status: 'pending' })],
      scores: [score({ studentId: 'WAIT', semester: '115-1', listeningScore: 130, listeningLevel: 'C1' })],
    });
    expect(result.skills.listening.examineeCount).toBe(0);
  });

  it('labels a prior zero without CEFR as 先前未作答', () => {
    const result = buildExamFactors({
      semester: '114-2',
      registrations: [registration({ studentId: 'BACK' })],
      scores: [
        score({ studentId: 'BACK', semester: '113-2', listeningScore: 0, listeningLevel: '' }),
        score({ studentId: 'BACK', semester: '114-2', listeningScore: 100, listeningLevel: 'B2' }),
      ],
    });
    expect(result.skills.listening.factors.priorLevel.groups.map((group) => group.label)).toEqual([
      '先前未作答',
    ]);
  });
});
