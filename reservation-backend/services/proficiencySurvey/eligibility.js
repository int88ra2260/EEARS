'use strict';

const { parseGradeNumber } = require('../learningAnalytics/kpiPopulationUtils');
const { normalizeCefr } = require('../learningJourney/utils/cefr');
const { isUsableSkillRawScore } = require('../learningJourney/utils/usableSkillScore');

const SURVEY_GRADES = new Set([1, 2, 3, 4]);
const LR_SKILLS = ['listening', 'reading'];
const SW_SKILLS = ['speaking', 'writing'];
const ALL_SKILLS = ['listening', 'reading', 'speaking', 'writing'];

const ROSTER_RULE = '大一至大四。聽讀兩科都已有有效成績，或說寫兩科都已有有效成績者，不列入自動名單。有效成績是原始分大於 1，或 CEFR 為 A1–C2。0 與 1 不算。只有單科的人仍列入。';

const EXAM_TYPES = [
  {
    code: 'BESTEP',
    label: '培力英檢(BESTEP)',
    skills: ALL_SKILLS,
    allowPartial: true,
    note: '聽讀、說寫可分開填。沒考的技能留空，不要填 0。',
  },
  {
    code: 'TOEIC',
    label: '多益聽力與閱讀測驗(TOEIC)',
    skills: ['listening', 'reading'],
    allowPartial: false,
    note: '不填口說、寫作。',
  },
  {
    code: 'TOEIC_SW',
    label: '多益口說與寫作測驗(TOEIC)',
    skills: ['speaking', 'writing'],
    allowPartial: true,
    note: '可以只有口說或只有寫作。',
  },
  {
    code: 'IELTS',
    label: '雅思(IELTS)',
    skills: ALL_SKILLS,
    allowPartial: false,
    decimals: true,
    note: '分數可以是小數。CEFR 請照成績單，系統不自行推算。',
  },
  {
    code: 'TOEFL_IBT_LEGACY',
    label: '舊制-托福網路化測驗(TOEFL-iBT)',
    skills: ALL_SKILLS,
    allowPartial: false,
    note: 'CEFR 請照成績單，系統不自行推算。',
  },
  {
    code: 'TOEFL_IBT_2026',
    label: '新制-托福網路化測驗(TOEFL-iBT)',
    skills: ALL_SKILLS,
    allowPartial: false,
    note: 'CEFR 請照成績單，系統不自行推算。',
  },
  {
    code: 'TOEFL_ITP',
    label: '托福紙筆測驗(TOEFL ITP)',
    skills: ['listening', 'reading'],
    allowPartial: false,
    note: '文法不納入四技能。',
  },
  {
    code: 'GEPT',
    label: '全民英檢(GEPT)',
    skills: ALL_SKILLS,
    allowPartial: false,
    note: '請填報考級別與各科通過情形。CEFR 請照級別對照，系統不自行推算。',
  },
  {
    code: 'CAMBRIDGE',
    label: '劍橋英檢(Cambridge)',
    skills: ALL_SKILLS,
    allowPartial: false,
    note: '請填測驗級別與整體成績。',
  },
];

const EXAM_TYPE_BY_CODE = new Map(EXAM_TYPES.map((item) => [item.code, item]));

function todayTaipei(at = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(at);
}

function compactName(value) {
  return String(value || '')
    .normalize('NFKC')
    .replace(/\s+/g, '')
    .replace(/（[^）]*）|\([^)]*\)/g, '')
    .trim();
}

function skillIsPresent(row) {
  if (!row) return false;
  if (normalizeCefr(row.cefr || row.cefrLevel)) return true;
  return isUsableSkillRawScore(row.rawScore);
}

function collectPresentSkills(skillRows) {
  const present = new Set();
  for (const row of skillRows || []) {
    const skill = String(row.skill || '').trim().toLowerCase();
    if (!ALL_SKILLS.includes(skill)) continue;
    if (skillIsPresent(row)) present.add(skill);
  }
  return present;
}

function hasCompletePair(present) {
  const hasLr = LR_SKILLS.every((skill) => present.has(skill));
  const hasSw = SW_SKILLS.every((skill) => present.has(skill));
  return hasLr || hasSw;
}

function surveyGrade(raw) {
  const grade = parseGradeNumber(raw);
  if (!SURVEY_GRADES.has(grade)) return null;
  return grade;
}

function isAutoCandidate(gradeRaw, presentSkills) {
  const grade = surveyGrade(gradeRaw);
  if (!grade) return false;
  const present = presentSkills instanceof Set ? presentSkills : new Set(presentSkills || []);
  return !hasCompletePair(present);
}

function matchDepartment(departments, { departmentCode, departmentName }) {
  const code = String(departmentCode || '').trim();
  if (code) {
    const byCode = (departments || []).find((row) => row.code === code);
    if (byCode) return byCode;
  }
  const name = compactName(departmentName);
  if (!name) return null;
  return (departments || []).find((row) => compactName(row.name) === name) || null;
}

function examTypeOf(code) {
  return EXAM_TYPE_BY_CODE.get(String(code || '').trim()) || null;
}

module.exports = {
  ALL_SKILLS,
  EXAM_TYPES,
  ROSTER_RULE,
  collectPresentSkills,
  compactName,
  examTypeOf,
  hasCompletePair,
  isAutoCandidate,
  matchDepartment,
  skillIsPresent,
  surveyGrade,
  todayTaipei,
};
