'use strict';

const { evaluateApplication, evaluateHistorical } = require('../services/englishTestReward/eligibility');
const { isApplicationWindowOpen, semesterOf } = require('../services/englishTestReward/calendar');
const { normalizeRows, planImport } = require('../services/englishTestReward/rewardImport');

const passingScores = { listening: 100, reading: 110, speaking: 280, writing: 290 };
const foreignFull = { listening: 130, reading: 130, speaking: 330, writing: 310 };

function priorGeneral(coveredSkills, status = 'approved') {
  return {
    rewardType: 'general',
    status,
    coveredSkills,
    rewardedSkills: coveredSkills,
  };
}

describe('english test reward eligibility', () => {
  it('awards 2000 when a non-foreign-language student reaches B2 on all four skills', () => {
    const result = evaluateApplication({
      rewardType: 'bestep',
      foreignLanguageMajor: false,
      scores: passingScores,
      records: [],
    });
    expect(result.allowed).toBe(true);
    expect(result.suggestedAmount).toBe(2000);
    expect(result.rewardedSkills).toBe('all_four');
    expect(result.half).toBe(false);
  });

  it('explains which skill missed the non-foreign B2 bar', () => {
    const result = evaluateApplication({
      rewardType: 'bestep',
      foreignLanguageMajor: false,
      scores: { ...passingScores, speaking: 279 },
      records: [],
    });
    expect(result.allowed).toBe(false);
    expect(result.reasons.join(' ')).toMatch(/口說未達非外文系 B2/);
    expect(result.reasons.join(' ')).toMatch(/279/);
  });

  it('requires two C1 skills for foreign-language majors', () => {
    const ok = evaluateApplication({
      rewardType: 'bestep',
      foreignLanguageMajor: true,
      scores: foreignFull,
      records: [],
    });
    expect(ok.allowed).toBe(true);
    expect(ok.suggestedAmount).toBe(2000);

    const short = evaluateApplication({
      rewardType: 'bestep',
      foreignLanguageMajor: true,
      scores: { listening: 130, reading: 100, speaking: 310, writing: 310 },
      records: [],
    });
    expect(short.allowed).toBe(false);
    expect(short.reasons.join(' ')).toMatch(/至少兩項達 C1/);
  });

  it('halves the bestep award when only one general skill pair was already paid', () => {
    const result = evaluateApplication({
      rewardType: 'bestep',
      foreignLanguageMajor: false,
      scores: { listening: 40, reading: 40, speaking: 280, writing: 280 },
      records: [priorGeneral('listening_reading')],
    });
    expect(result.allowed).toBe(true);
    expect(result.half).toBe(true);
    expect(result.suggestedAmount).toBe(1000);
    expect(result.rewardedSkills).toBe('speaking_writing');
    expect(result.notes.join(' ')).toMatch(/1,000/);
  });

  it('blocks bestep when the unpaid pair misses the half-award bar', () => {
    const result = evaluateApplication({
      rewardType: 'bestep',
      foreignLanguageMajor: true,
      scores: { listening: 140, reading: 140, speaking: 300, writing: 330 },
      records: [priorGeneral('listening_reading')],
    });
    expect(result.allowed).toBe(false);
    expect(result.reasons.join(' ')).toMatch(/口說未達外文系 B2\+/);
  });

  it('blocks a second bestep award and an award that already covers all four skills', () => {
    const again = evaluateApplication({
      rewardType: 'bestep',
      scores: passingScores,
      records: [{ rewardType: 'bestep', status: 'sent_to_cashier', rewardedSkills: 'all_four' }],
    });
    expect(again.allowed).toBe(false);
    expect(again.reasons[0]).toMatch(/每人只能領一次/);

    const covered = evaluateApplication({
      rewardType: 'bestep',
      scores: passingScores,
      records: [priorGeneral('listening_reading'), priorGeneral('speaking_writing')],
    });
    expect(covered.allowed).toBe(false);
    expect(covered.reasons[0]).toMatch(/聽說讀寫/);
  });

  it('blocks both reward types after a department subsidy', () => {
    const records = [{ rewardType: 'department_subsidy', status: 'approved', departmentSubsidy: true }];
    const bestep = evaluateApplication({ rewardType: 'bestep', scores: passingScores, records });
    const general = evaluateApplication({
      rewardType: 'general',
      coveredSkills: 'listening_reading',
      records,
    });
    expect(bestep.reasons[0]).toMatch(/系所或其他系院/);
    expect(general.reasons[0]).toMatch(/系所或其他系院/);
  });

  it('blocks overlapping general awards and allows the unpaid pair', () => {
    const same = evaluateApplication({
      rewardType: 'general',
      coveredSkills: 'listening_reading',
      records: [priorGeneral('listening_reading')],
    });
    expect(same.allowed).toBe(false);
    expect(same.reasons[0]).toMatch(/不能重複申請/);

    const other = evaluateApplication({
      rewardType: 'general',
      coveredSkills: 'speaking_writing',
      records: [priorGeneral('listening_reading')],
    });
    expect(other.allowed).toBe(true);
    expect(other.suggestedAmount).toBeNull();
    expect(other.notes.join(' ')).toMatch(/承辦人/);
  });

  it('treats an open application as reserved skills', () => {
    const result = evaluateApplication({
      rewardType: 'general',
      coveredSkills: 'all_four',
      records: [priorGeneral('listening_reading', 'submitted')],
    });
    expect(result.allowed).toBe(false);
    expect(result.reasons[0]).toMatch(/進行中/);
  });
});

describe('english test reward history import', () => {
  it('imports a past bestep award without rescoring, then blocks a duplicate', () => {
    const first = evaluateHistorical({
      rewardType: 'bestep',
      status: 'approved',
    }, []);
    expect(first.ok).toBe(true);
    expect(first.rewardedSkills).toBe('all_four');

    const second = evaluateHistorical({
      rewardType: 'bestep',
      status: 'approved',
    }, [{ rewardType: 'bestep', status: 'approved', rewardedSkills: 'all_four' }]);
    expect(second.ok).toBe(false);
    expect(second.reasons[0]).toMatch(/已經有培力英檢獎勵/);
  });

  it('marks a bestep import as the unpaid pair when a general award already exists', () => {
    const result = evaluateHistorical({
      rewardType: 'bestep',
      status: 'approved',
    }, [priorGeneral('listening_reading')]);
    expect(result.ok).toBe(true);
    expect(result.rewardedSkills).toBe('speaking_writing');
  });

  it('rejects the whole plan when any row conflicts', () => {
    const parsed = normalizeRows([
      {
        學號: 'B1090001',
        姓名: '測試生',
        獎勵類型: '培力英檢',
        學年度: '113',
        學期: '1',
        狀態: '審查合格',
        金額: '2000',
        外文系: '否',
      },
      {
        學號: 'B1090001',
        姓名: '測試生',
        獎勵類型: '培力英檢',
        學年度: '113',
        學期: '2',
        狀態: '審查合格',
        金額: '2000',
        外文系: '否',
      },
    ]);
    expect(parsed.errors).toEqual([]);
    const plan = planImport(parsed.rows, new Map());
    expect(plan.planned).toHaveLength(1);
    expect(plan.errors).toHaveLength(1);
    expect(plan.errors[0].row).toBe(3);
  });
});

describe('english test reward calendar', () => {
  it('opens in May and October and reads the semester table', () => {
    expect(isApplicationWindowOpen(new Date('2026-05-15T04:00:00.000Z'), {})).toBe(true);
    expect(isApplicationWindowOpen(new Date('2026-10-01T00:00:00.000Z'), {})).toBe(true);
    expect(isApplicationWindowOpen(new Date('2026-12-05T04:00:00.000Z'), {})).toBe(false);
    expect(isApplicationWindowOpen(new Date('2026-12-05T04:00:00.000Z'), { ENGLISH_TEST_REWARD_WINDOW: 'open' })).toBe(true);
    expect(semesterOf(new Date('2026-12-05T04:00:00.000Z')).semesterKey).toBe('115-1');
  });
});
