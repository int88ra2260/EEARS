'use strict';

const {
  collectPresentSkills,
  hasCompletePair,
  isAutoCandidate,
  matchDepartment,
  skillIsPresent,
} = require('../services/proficiencySurvey/eligibility');
const { decideIngest, incomingSkillRows, skillSignature } = require('../services/proficiencySurvey/ingestExam');

describe('proficiency survey roster rule', () => {
  it('includes year 1-4 students who lack both a listening-reading pair and a speaking-writing pair', () => {
    expect(isAutoCandidate('大二', [])).toBe(true);
    expect(isAutoCandidate(1, ['listening'])).toBe(true);
    expect(isAutoCandidate('大四', ['speaking'])).toBe(true);
    expect(isAutoCandidate(3, ['listening', 'speaking'])).toBe(true);
  });

  it('excludes anyone outside year 1-4 and anyone who already has one complete pair', () => {
    expect(isAutoCandidate('大五', [])).toBe(false);
    expect(isAutoCandidate('研一', [])).toBe(false);
    expect(isAutoCandidate(null, [])).toBe(false);
    expect(isAutoCandidate('大一', ['listening', 'reading'])).toBe(false);
    expect(isAutoCandidate(2, ['speaking', 'writing'])).toBe(false);
    expect(isAutoCandidate('大三', ['listening', 'reading', 'speaking'])).toBe(false);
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
    expect(hasCompletePair(present)).toBe(false);
    expect([...present]).toEqual(['reading']);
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
});
