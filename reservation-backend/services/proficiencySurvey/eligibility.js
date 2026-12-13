'use strict';

const { parseGradeNumber } = require('../learningAnalytics/kpiPopulationUtils');
const { normalizeCefr } = require('../learningJourney/utils/cefr');
const { isUsableSkillRawScore } = require('../learningJourney/utils/usableSkillScore');

const SURVEY_GRADES = new Set([1, 2, 3, 4]);
const COHORT_PREFIXES = {
  '115-1': ['B12', 'B13', 'B14', 'B15'],
  '115-2': ['B12', 'B13', 'B14', 'B15'],
  '116-1': ['B13', 'B14', 'B15', 'B16'],
  '116-2': ['B13', 'B14', 'B15', 'B16'],
};
const ALL_SKILLS = ['listening', 'reading', 'speaking', 'writing'];

const ROSTER_RULE = '只調查 25 個系所裡、該學期在學名單中的本國學生，而且完全沒有有效英檢成績。名冊標成非本國的學生（僑生、外國學生）不列入。正式成績、培力原始成績、舊追蹤成績任一層，只要有一項有效的聽、讀、說、寫分數或級別就排除。作廢與重複不算。原始分 0 與 1 是缺考占位，不算有效成績。115-1 與 115-2 只含學號 B12、B13、B14、B15 開頭。116-1 與 116-2 只含學號 B13、B14、B15、B16 開頭。';

const EXAM_TYPES = [
  {
    code: 'BESTEP',
    label: '培力英檢(BESTEP)',
    skills: ALL_SKILLS,
    allowPartial: true,
    note: '聽讀、說寫可分開填。沒考的技能留空，不要填 0。CEFR 由系統對照表帶出。',
  },
  {
    code: 'TOEIC',
    label: '多益聽力與閱讀測驗(TOEIC)',
    skills: ['listening', 'reading'],
    allowPartial: false,
    note: '不填口說、寫作。CEFR 由系統對照表帶出。',
  },
  {
    code: 'TOEIC_SW',
    label: '多益口說與寫作測驗(TOEIC)',
    skills: ['speaking', 'writing'],
    allowPartial: true,
    note: '可以只有口說或只有寫作。CEFR 由系統對照表帶出。',
  },
  {
    code: 'IELTS',
    label: '雅思(IELTS)',
    skills: ALL_SKILLS,
    allowPartial: false,
    decimals: true,
    note: '分數可以是小數。CEFR 由系統對照表帶出，不能自填。',
  },
  {
    code: 'TOEFL_IBT_LEGACY',
    label: '舊制-托福網路化測驗(TOEFL-iBT)',
    skills: ALL_SKILLS,
    allowPartial: false,
    note: 'CEFR 由系統對照表帶出，不能自填。',
  },
  {
    code: 'TOEFL_IBT_2026',
    label: '新制-托福網路化測驗(TOEFL-iBT)',
    skills: ALL_SKILLS,
    allowPartial: false,
    note: '新制分數是 1–6。CEFR 由系統對照表帶出，不能自填。',
  },
  {
    code: 'TOEFL_ITP',
    label: '托福紙筆測驗(TOEFL ITP)',
    skills: ['listening', 'reading'],
    allowPartial: false,
    note: '文法不納入四技能。CEFR 由系統對照表帶出。',
  },
  {
    code: 'GEPT',
    label: '全民英檢(GEPT)',
    skills: ALL_SKILLS,
    levelBased: true,
    allowPartial: true,
    note: '請填報考級別，並勾有考的技能。CEFR 由系統依級別帶出，不能自填。',
  },
  {
    code: 'CAMBRIDGE',
    label: '劍橋英檢(Cambridge)',
    skills: ALL_SKILLS,
    allowPartial: true,
    levelBased: true,
    note: '請填測驗級別，並勾有考的技能。CEFR 由系統依級別帶出，不能自填。',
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

function surveyGrade(raw) {
  const grade = parseGradeNumber(raw);
  if (!SURVEY_GRADES.has(grade)) return null;
  return grade;
}

function isDomesticSurveyStudent(isDomestic) {
  return isDomestic !== false && isDomestic !== 0;
}

function matchesSurveyCohort(semesterId, studentId) {
  const prefixes = COHORT_PREFIXES[String(semesterId || '').trim()];
  if (!prefixes) return true;
  const id = String(studentId || '').trim().toUpperCase();
  return prefixes.some((prefix) => id.startsWith(prefix));
}

function isAutoCandidate(presentSkills) {
  const present = presentSkills instanceof Set ? presentSkills : new Set(presentSkills || []);
  return present.size === 0;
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
  isAutoCandidate,
  isDomesticSurveyStudent,
  matchesSurveyCohort,
  matchDepartment,
  skillIsPresent,
  surveyGrade,
  todayTaipei,
};
