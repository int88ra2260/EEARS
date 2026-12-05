'use strict';

/**
 * 培力英檢獎勵標準依 113.06.26 要點附件 1、附件 2。
 * 分數門檻是審查依據；學生自填的 CEFR 只留紀錄，不拿來判斷。
 * 一般英語文測驗獎勵目前沒有金額對照表，達標金額由承辦人登錄。
 */

const SKILL = Object.freeze({
  LISTENING: 'listening',
  READING: 'reading',
  SPEAKING: 'speaking',
  WRITING: 'writing',
});

const ALL_SKILLS = Object.freeze([
  SKILL.LISTENING,
  SKILL.READING,
  SKILL.SPEAKING,
  SKILL.WRITING,
]);

const SKILL_LABEL = Object.freeze({
  listening: '聽力',
  reading: '閱讀',
  speaking: '口說',
  writing: '寫作',
});

const COVERED_TO_SKILLS = Object.freeze({
  listening_reading: Object.freeze([SKILL.LISTENING, SKILL.READING]),
  speaking_writing: Object.freeze([SKILL.SPEAKING, SKILL.WRITING]),
  all_four: ALL_SKILLS,
});

const SUCCESS_STATUSES = new Set(['approved', 'sent_to_cashier']);
const OPEN_STATUSES = new Set(['submitted', 'received']);

const THRESHOLD = Object.freeze({
  lrB2: 100,
  lrC1: 130,
  swB2: 280,
  swB2Plus: 310,
  swC1: 330,
});

function skillsOfCovered(covered) {
  const list = COVERED_TO_SKILLS[covered];
  return list ? [...list] : [];
}

function coveredFromSkills(skills) {
  const set = new Set(skills);
  const has = (skill) => set.has(skill);
  const all = ALL_SKILLS.every(has);
  if (all && set.size === 4) return 'all_four';
  if (has(SKILL.LISTENING) && has(SKILL.READING) && set.size === 2) return 'listening_reading';
  if (has(SKILL.SPEAKING) && has(SKILL.WRITING) && set.size === 2) return 'speaking_writing';
  return null;
}

function labelSkills(skills) {
  return skills.map((skill) => SKILL_LABEL[skill] || skill).join('、');
}

function scoreOf(scores, skill) {
  if (!scores) return null;
  const raw = scores[skill];
  if (raw == null || raw === '') return null;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0 || value > 1000) return null;
  return value;
}

function meetsB2(skill, score) {
  if (skill === SKILL.LISTENING || skill === SKILL.READING) return score >= THRESHOLD.lrB2;
  return score >= THRESHOLD.swB2;
}

function meetsB2Plus(skill, score) {
  if (skill === SKILL.LISTENING || skill === SKILL.READING) return score >= THRESHOLD.lrB2;
  return score >= THRESHOLD.swB2Plus;
}

function meetsC1(skill, score) {
  if (skill === SKILL.LISTENING || skill === SKILL.READING) return score >= THRESHOLD.lrC1;
  return score >= THRESHOLD.swC1;
}

function b2Need(skill) {
  return skill === SKILL.LISTENING || skill === SKILL.READING ? THRESHOLD.lrB2 : THRESHOLD.swB2;
}

function b2PlusNeed(skill) {
  return skill === SKILL.LISTENING || skill === SKILL.READING ? THRESHOLD.lrB2 : THRESHOLD.swB2Plus;
}

function priorFromRecords(records) {
  const success = new Set();
  const open = new Set();
  let departmentSubsidy = false;
  let bestepSuccess = false;
  let bestepOpen = false;
  for (const row of records || []) {
    if (!row || row.status === 'rejected') continue;
    if (row.rewardType === 'department_subsidy' || row.departmentSubsidy === true) {
      departmentSubsidy = true;
    }
    if (row.rewardType === 'department_subsidy') continue;
    const skills = skillsOfCovered(row.rewardedSkills || row.coveredSkills);
    if (row.rewardType === 'bestep' && SUCCESS_STATUSES.has(row.status)) bestepSuccess = true;
    if (row.rewardType === 'bestep' && OPEN_STATUSES.has(row.status)) bestepOpen = true;
    const bucket = SUCCESS_STATUSES.has(row.status)
      ? success
      : OPEN_STATUSES.has(row.status)
        ? open
        : null;
    if (!bucket) continue;
    skills.forEach((skill) => bucket.add(skill));
  }
  return { success, open, departmentSubsidy, bestepSuccess, bestepOpen };
}

function overlapMessage(skills, kind) {
  const names = labelSkills(skills);
  if (kind === 'open') return `${names}已有進行中的申請，不能重複申請。`;
  return `${names}已經有審查合格或已送出納的獎勵紀錄，不能重複申請。`;
}

function departmentReason() {
  return '已獲得系所或其他系院的語文測驗補助，不能申請中心的英語文測驗獎勵。';
}

function collectScoreFailures(skills, scores, foreignLanguageMajor, mode) {
  const reasons = [];
  const present = [];
  for (const skill of skills) {
    const score = scoreOf(scores, skill);
    if (score == null) {
      reasons.push(`請填寫${SKILL_LABEL[skill]}分數（0 到 1000 的整數）。`);
      continue;
    }
    present.push({ skill, score });
  }
  if (reasons.length) return reasons;

  if (mode === 'half') {
    const need = foreignLanguageMajor ? meetsB2Plus : meetsB2;
    const levelName = foreignLanguageMajor ? 'B2+' : 'B2';
    for (const item of present) {
      if (need(item.skill, item.score)) continue;
      const threshold = foreignLanguageMajor ? b2PlusNeed(item.skill) : b2Need(item.skill);
      reasons.push(
        `${SKILL_LABEL[item.skill]}未達${foreignLanguageMajor ? '外文系' : '非外文系'} ${levelName}（需 ${threshold} 分以上），目前 ${item.score} 分。`
      );
    }
    return reasons;
  }

  if (!foreignLanguageMajor) {
    for (const item of present) {
      if (meetsB2(item.skill, item.score)) continue;
      reasons.push(
        `${SKILL_LABEL[item.skill]}未達非外文系 B2（需 ${b2Need(item.skill)} 分以上），目前 ${item.score} 分。`
      );
    }
    return reasons;
  }

  let c1Count = 0;
  for (const item of present) {
    if (!meetsB2Plus(item.skill, item.score)) {
      reasons.push(
        `${SKILL_LABEL[item.skill]}未達外文系 B2+（需 ${b2PlusNeed(item.skill)} 分以上），目前 ${item.score} 分。`
      );
    }
    if (meetsC1(item.skill, item.score)) c1Count += 1;
  }
  if (!reasons.length && c1Count < 2) {
    reasons.push(
      `外文系須至少兩項達 C1（聽讀 130 分、口說與寫作 330 分以上），其餘兩項達 B2+。目前達 C1 的有 ${c1Count} 項。`
    );
  }
  return reasons;
}

function bestepTargetSkills(prior) {
  const remaining = ALL_SKILLS.filter((skill) => !prior.success.has(skill));
  if (remaining.length === 4) {
    return { skills: remaining, half: false, covered: 'all_four' };
  }
  const covered = coveredFromSkills(remaining);
  if (remaining.length === 2 && covered) {
    return { skills: remaining, half: true, covered };
  }
  if (remaining.length === 0) {
    return {
      skills: [],
      half: false,
      covered: null,
      error: '已領過涵蓋聽說讀寫的獎勵，不能再申請培力英檢獎勵。',
    };
  }
  return {
    skills: [],
    half: false,
    covered: null,
    error: '既有獎勵項目無法對成聽讀或說寫其中一組，請先由承辦人更正舊資料。',
  };
}

/**
 * @param {{
 *   rewardType: string,
 *   coveredSkills?: string|null,
 *   foreignLanguageMajor?: boolean,
 *   scores?: object,
 *   declareDepartmentSubsidy?: boolean,
 *   records?: object[],
 * }} input
 */
function evaluateApplication(input) {
  const reasons = [];
  const notes = [];
  const prior = priorFromRecords(input.records);
  const foreignLanguageMajor = input.foreignLanguageMajor === true;

  if (input.declareDepartmentSubsidy || prior.departmentSubsidy) {
    return {
      allowed: false,
      reasons: [departmentReason()],
      notes,
      suggestedAmount: null,
      rewardedSkills: null,
      half: false,
    };
  }

  if (input.rewardType === 'general') {
    const skills = skillsOfCovered(input.coveredSkills);
    if (!skills.length) {
      reasons.push('請選擇這次成績涵蓋聽讀、說寫或四項。');
    } else if (!reasons.length) {
      const openHit = skills.filter((skill) => prior.open.has(skill));
      const successHit = skills.filter((skill) => prior.success.has(skill));
      if (successHit.length) reasons.push(overlapMessage(successHit, 'success'));
      if (openHit.length) reasons.push(overlapMessage(openHit, 'open'));
    }
    if (!reasons.length) {
      notes.push('一般英語文測驗獎勵的金額由承辦人依要點登錄。');
    }
    return {
      allowed: reasons.length === 0,
      reasons,
      notes,
      suggestedAmount: null,
      rewardedSkills: reasons.length ? null : (input.coveredSkills || null),
      half: false,
    };
  }

  if (input.rewardType !== 'bestep') {
    reasons.push('請選擇培力英檢獎勵或一般英語文測驗獎勵。');
    return {
      allowed: false,
      reasons,
      notes,
      suggestedAmount: null,
      rewardedSkills: null,
      half: false,
    };
  }

  if (prior.bestepSuccess) {
    return {
      allowed: false,
      reasons: ['在學期間已經領過培力英檢獎勵，每人只能領一次。'],
      notes,
      suggestedAmount: null,
      rewardedSkills: null,
      half: false,
    };
  }
  if (prior.bestepOpen) {
    return {
      allowed: false,
      reasons: ['已有進行中的培力英檢獎勵申請。'],
      notes,
      suggestedAmount: null,
      rewardedSkills: null,
      half: false,
    };
  }

  const target = bestepTargetSkills(prior);
  if (target.error && !prior.bestepSuccess) reasons.push(target.error);

  const missing = ALL_SKILLS.filter((skill) => scoreOf(input.scores, skill) == null);
  if (missing.length) {
    reasons.push(`請填寫${labelSkills(missing)}分數（0 到 1000 的整數）。培力英檢要有聽說讀寫四項成績。`);
  }

  if (!reasons.length) {
    const scoreReasons = collectScoreFailures(
      target.skills,
      input.scores,
      foreignLanguageMajor,
      target.half ? 'half' : 'full'
    );
    reasons.push(...scoreReasons);
  }

  if (!reasons.length && target.half) {
    const paid = ALL_SKILLS.filter((skill) => prior.success.has(skill));
    notes.push(
      `先前已領過${labelSkills(paid)}獎勵，這次只審查${labelSkills(target.skills)}，金額為 1,000 元。`
    );
  }

  return {
    allowed: reasons.length === 0,
    reasons,
    notes,
    suggestedAmount: reasons.length ? null : (target.half ? 1000 : 2000),
    rewardedSkills: reasons.length ? null : target.covered,
    half: !reasons.length && target.half,
  };
}

/**
 * 舊資料是已經發生的事實，不再用分數門檻重算。
 * 仍檢查同一人不能重複領同一範圍。
 */
function evaluateHistorical(input, records) {
  const reasons = [];
  const prior = priorFromRecords(records);
  if (input.rewardType === 'department_subsidy') {
    return {
      ok: true,
      reasons,
      rewardedSkills: null,
    };
  }
  if (input.rewardType === 'general') {
    const skills = skillsOfCovered(input.coveredSkills);
    if (!skills.length) {
      return { ok: false, reasons: ['一般英語文測驗獎勵要填涵蓋項目：聽讀、說寫或四項。'], rewardedSkills: null };
    }
    if (input.status === 'rejected') {
      return { ok: true, reasons, rewardedSkills: input.coveredSkills };
    }
    const openHit = skills.filter((skill) => prior.open.has(skill));
    const successHit = skills.filter((skill) => prior.success.has(skill));
    if (successHit.length) reasons.push(overlapMessage(successHit, 'success'));
    if (openHit.length) reasons.push(overlapMessage(openHit, 'open'));
    return { ok: reasons.length === 0, reasons, rewardedSkills: input.coveredSkills };
  }
  if (input.rewardType !== 'bestep') {
    return { ok: false, reasons: ['獎勵類型請填培力英檢、一般英檢或系所補助。'], rewardedSkills: null };
  }
  if (input.status === 'rejected') {
    const covered = input.rewardedSkills || 'all_four';
    if (!skillsOfCovered(covered).length) {
      return { ok: false, reasons: ['培力英檢的本次獎勵項目請填聽讀、說寫或四項。'], rewardedSkills: null };
    }
    return { ok: true, reasons, rewardedSkills: covered };
  }
  if (prior.bestepSuccess || prior.bestepOpen) {
    reasons.push('這位學生已經有培力英檢獎勵紀錄，不能再匯入一筆。');
  }
  let covered = input.rewardedSkills || null;
  if (!covered) {
    const target = bestepTargetSkills(prior);
    if (target.error) reasons.push(target.error);
    covered = target.covered;
  } else if (!skillsOfCovered(covered).length) {
    reasons.push('培力英檢的本次獎勵項目請填聽讀、說寫或四項。');
    covered = null;
  } else {
    const skills = skillsOfCovered(covered);
    const successHit = skills.filter((skill) => prior.success.has(skill));
    const openHit = skills.filter((skill) => prior.open.has(skill));
    if (successHit.length) reasons.push(overlapMessage(successHit, 'success'));
    if (openHit.length) reasons.push(overlapMessage(openHit, 'open'));
  }
  return { ok: reasons.length === 0, reasons, rewardedSkills: covered };
}

module.exports = {
  SKILL,
  ALL_SKILLS,
  SKILL_LABEL,
  THRESHOLD,
  skillsOfCovered,
  coveredFromSkills,
  priorFromRecords,
  evaluateApplication,
  evaluateHistorical,
};
