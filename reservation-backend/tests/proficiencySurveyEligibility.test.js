'use strict';

const {
  collectPresentSkills,
  isAutoCandidate,
  isDomesticSurveyStudent,
  matchDepartment,
  matchesSurveyCohort,
  skillIsPresent,
} = require('../services/proficiencySurvey/eligibility');
const { annotateExam, decideIngest, incomingSkillRows, mapIncomingExam, skillSignature } = require('../services/proficiencySurvey/ingestExam');

describe('proficiency survey roster rule', () => {
  it('includes a student with no valid skill and excludes anyone with one valid skill', () => {
    expect(isAutoCandidate([])).toBe(true);
    expect(isAutoCandidate(new Set())).toBe(true);
    expect(isAutoCandidate(['listening'])).toBe(false);
    expect(isAutoCandidate(['speaking'])).toBe(false);
    expect(isAutoCandidate(['listening', 'reading'])).toBe(false);
  });

  it('does not treat placeholder scores 0 and 1 as a skill, and does treat a CEFR level as one', () => {
    expect(skillIsPresent({ rawScore: 0 })).toBe(false);
    expect(skillIsPresent({ rawScore: 1 })).toBe(false);
    expect(skillIsPresent({ rawScore: 2 })).toBe(true);
    expect(skillIsPresent({ cefr: 'B1' })).toBe(true);
    const present = collectPresentSkills([
      { skill: 'listening', rawScore: 0 },
      { skill: 'reading', cefr: 'A2' },
    ]);
    expect(isAutoCandidate(present)).toBe(false);
    expect([...present]).toEqual(['reading']);
  });

  it('keeps only the semester cohort prefixes and leaves other semesters unchanged', () => {
    expect(matchesSurveyCohort('115-1', 'B129000001')).toBe(true);
    expect(matchesSurveyCohort('115-2', 'b15')).toBe(true);
    expect(matchesSurveyCohort('115-1', 'B119000001')).toBe(false);
    expect(matchesSurveyCohort('115-2', 'B169000001')).toBe(false);
    expect(matchesSurveyCohort('116-1', 'B139000001')).toBe(true);
    expect(matchesSurveyCohort('116-2', 'B169000001')).toBe(true);
    expect(matchesSurveyCohort('116-1', 'B129000001')).toBe(false);
    expect(matchesSurveyCohort('116-2', 'B179000001')).toBe(false);
    expect(matchesSurveyCohort('TEST', 'EMICENTER')).toBe(true);
    expect(matchesSurveyCohort('114-1', 'B109000001')).toBe(true);
  });

  it('keeps domestic students and students without an identity flag, and drops non-domestic students', () => {
    expect(isDomesticSurveyStudent(true)).toBe(true);
    expect(isDomesticSurveyStudent(null)).toBe(true);
    expect(isDomesticSurveyStudent(undefined)).toBe(true);
    expect(isDomesticSurveyStudent(false)).toBe(false);
    expect(isDomesticSurveyStudent(0)).toBe(false);
  });

  it('matches a department by code before the roster name', () => {
    const departments = [
      { code: 'B102', name: '外國語文學系' },
      { code: 'B401', name: '企業管理學系' },
    ];
    expect(matchDepartment(departments, { departmentCode: 'B401', departmentName: '別的名字' }).code).toBe('B401');
    expect(matchDepartment(departments, { departmentName: '外國語文學系（外文）' }).code).toBe('B102');
  });
});

describe('proficiency survey ingest', () => {
  const incoming = incomingSkillRows({
    listening: { rawScore: '80', cefr: 'B1' },
    reading: { rawScore: '', cefr: '' },
  });

  it('creates when there is no existing attempt and skips an identical one', () => {
    expect(decideIngest(null, incoming)).toBe('create');
    expect(decideIngest([
      { skill: 'listening', rawScore: 80, cefr: 'B1' },
    ], incoming)).toBe('already');
  });

  it('does not overwrite a same-day exam whose scores differ', () => {
    expect(decideIngest([
      { skill: 'listening', rawScore: 90, cefr: 'B2' },
    ], incoming)).toBe('conflict');
    expect(skillSignature(incoming)).toBe('listening:80:B1');
  });

  it('maps a raw score with the versioned table and leaves an unmapped score out of the library', () => {
    const mapped = mapIncomingExam({
      examType: 'TOEIC',
      examDate: '2026-11-21',
      skills: { listening: { rawScore: 400 } },
    });
    expect(mapped.ok).toBe(true);
    expect(mapped.skills[0].cefr).toBe('B2');
    expect(mapped.mappingVersion).toBe('2026-v1');

    const tooLow = mapIncomingExam({
      examType: 'TOEIC',
      examDate: '2026-11-21',
      skills: { listening: { rawScore: 10 } },
    });
    expect(tooLow.ok).toBe(false);

    const gept = mapIncomingExam({
      examType: 'GEPT',
      level: '中級',
      skills: { listening: { taken: true } },
    });
    expect(gept.ok).toBe(true);
    expect(gept.skills[0].cefr).toBe('B1');
  });

  it('keeps CEFR on the skills that map and lists skills in listening, reading, speaking, writing order', () => {
    const annotated = annotateExam({
      examType: 'BESTEP',
      examDate: '2026-12-02',
      skills: {
        reading: { rawScore: 104 },
        writing: { rawScore: 220 },
        speaking: { rawScore: 220 },
        listening: { rawScore: 108 },
      },
    });
    expect(Object.keys(annotated.skills)).toEqual(['listening', 'reading', 'speaking', 'writing']);
    expect(annotated.skills.listening.cefr).toBe('B2');
    expect(annotated.skills.reading.cefr).toBe('B2');
    expect(annotated.skills.speaking.cefr).toBe('A2');
    expect(annotated.skills.writing.cefr).toBe('A2');
    expect(annotated.ok).toBe(true);
  });
});
