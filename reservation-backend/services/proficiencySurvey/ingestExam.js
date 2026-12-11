'use strict';

const { normalizeCefr, getCefrRank } = require('../learningJourney/utils/cefr');
const {
  MAPPING_VERSION,
  inferCefrFromLevel,
  inferCefrFromScore,
  isLevelBasedExam,
} = require('../learningJourney/utils/cefrScoreMapping');

function scoreText(value) {
  if (value == null || value === '') return '';
  const number = Number(value);
  if (!Number.isFinite(number)) return '';
  return String(number);
}

function skillSignature(skills) {
  return (skills || [])
    .map((row) => {
      const skill = String(row.skill || '').trim().toLowerCase();
      const cefr = normalizeCefr(row.cefr || row.cefrLevel) || '';
      return `${skill}:${scoreText(row.rawScore)}:${cefr}`;
    })
    .filter((part) => !part.startsWith(':'))
    .sort()
    .join('|');
}

function decideIngest(existingSkills, incomingSkills) {
  if (!existingSkills) return 'create';
  if (skillSignature(existingSkills) === skillSignature(incomingSkills)) return 'already';
  return 'conflict';
}

function incomingSkillRows(skills) {
  const rows = [];
  for (const [skill, value] of Object.entries(skills || {})) {
    const raw = value && value.rawScore != null && value.rawScore !== '' ? Number(value.rawScore) : null;
    const cefr = normalizeCefr(value && value.cefr);
    const hasRaw = Number.isFinite(raw);
    const taken = Boolean(value && value.taken);
    if (!hasRaw && !cefr && !taken) continue;
    rows.push({
      skill,
      rawScore: hasRaw ? raw : null,
      cefr,
      cefrRank: cefr ? getCefrRank(cefr) : null,
    });
  }
  return rows;
}

const SKILL_ORDER = ['listening', 'reading', 'speaking', 'writing'];

function annotateExam(exam) {
  const examType = String(exam?.examType || '').trim();
  const source = exam?.skills || {};
  const keys = Object.keys(source).sort((left, right) => {
    const leftIndex = SKILL_ORDER.indexOf(left);
    const rightIndex = SKILL_ORDER.indexOf(right);
    return (leftIndex < 0 ? 99 : leftIndex) - (rightIndex < 0 ? 99 : rightIndex);
  });
  const skills = {};
  let reason = null;
  if (isLevelBasedExam(examType)) {
    const mapped = inferCefrFromLevel({ examType, level: exam?.level });
    reason = mapped.isMapped ? null : mapped.reason;
    for (const skill of keys) {
      skills[skill] = { ...source[skill], cefr: mapped.isMapped ? mapped.cefr : null };
    }
  } else {
    for (const skill of keys) {
      const mapped = inferCefrFromScore({
        examType,
        skill,
        rawScore: source[skill]?.rawScore,
        examDate: exam?.examDate || null,
      });
      skills[skill] = { ...source[skill], cefr: mapped.isMapped ? mapped.cefr : null };
      if (!mapped.isMapped && !reason) reason = mapped.reason;
    }
  }
  const filled = incomingSkillRows(skills);
  const ok = filled.length > 0 && filled.every((row) => row.cefr);
  return { ok, reason: ok ? null : reason, skills };
}

function mapIncomingExam(exam) {
  const examType = String(exam?.examType || '').trim();
  const filled = incomingSkillRows(exam?.skills);
  if (!filled.length) return { ok: false, reason: 'SKILL_REQUIRED', skills: [] };
  if (isLevelBasedExam(examType)) {
    const mapped = inferCefrFromLevel({ examType, level: exam?.level });
    if (!mapped.isMapped) return { ok: false, reason: mapped.reason, skills: [] };
    return {
      ok: true,
      mappingVersion: mapped.version || MAPPING_VERSION,
      skills: filled.map((row) => ({
        ...row,
        cefr: mapped.cefr,
        cefrRank: mapped.cefrRank,
        isInferred: true,
      })),
    };
  }
  const skills = [];
  for (const row of filled) {
    const mapped = inferCefrFromScore({
      examType,
      skill: row.skill,
      rawScore: row.rawScore,
      examDate: exam?.examDate || null,
    });
    if (!mapped.isMapped) return { ok: false, reason: mapped.reason, skill: row.skill, skills: [] };
    skills.push({
      skill: row.skill,
      rawScore: mapped.rawScore,
      cefr: mapped.cefr,
      cefrRank: mapped.cefrRank,
      isInferred: true,
    });
  }
  return { ok: true, mappingVersion: MAPPING_VERSION, skills };
}

function examScopeOf(skills) {
  const names = new Set((skills || []).map((row) => row.skill));
  const lr = names.has('listening') || names.has('reading');
  const sw = names.has('speaking') || names.has('writing');
  if (lr && sw) return 'ALL';
  if (sw) return 'SW';
  return 'LR';
}

module.exports = {
  annotateExam,
  decideIngest,
  examScopeOf,
  incomingSkillRows,
  mapIncomingExam,
  skillSignature,
};
