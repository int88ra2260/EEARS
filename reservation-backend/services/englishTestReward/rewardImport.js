'use strict';

const { evaluateHistorical } = require('./eligibility');

const TYPE_ALIASES = new Map([
  ['培力英檢', 'bestep'],
  ['培力', 'bestep'],
  ['bestep', 'bestep'],
  ['一般英檢', 'general'],
  ['一般英語文測驗', 'general'],
  ['一般', 'general'],
  ['general', 'general'],
  ['系所補助', 'department_subsidy'],
  ['系院補助', 'department_subsidy'],
  ['department_subsidy', 'department_subsidy'],
]);

const STATUS_ALIASES = new Map([
  ['已送出', 'submitted'],
  ['已申請', 'submitted'],
  ['submitted', 'submitted'],
  ['已收件', 'received'],
  ['received', 'received'],
  ['審查合格', 'approved'],
  ['合格', 'approved'],
  ['approved', 'approved'],
  ['不合格', 'rejected'],
  ['審查不合格', 'rejected'],
  ['rejected', 'rejected'],
  ['已送出納', 'sent_to_cashier'],
  ['sent_to_cashier', 'sent_to_cashier'],
]);

const COVERED_ALIASES = new Map([
  ['聽讀', 'listening_reading'],
  ['聽力閱讀', 'listening_reading'],
  ['listening_reading', 'listening_reading'],
  ['說寫', 'speaking_writing'],
  ['口說寫作', 'speaking_writing'],
  ['speaking_writing', 'speaking_writing'],
  ['四項', 'all_four'],
  ['聽說讀寫', 'all_four'],
  ['all_four', 'all_four'],
]);

const IDENTITY_ALIASES = new Map([
  ['一般生', 'regular'],
  ['學位生', 'regular'],
  ['regular', 'regular'],
  ['僑生', 'overseas'],
  ['overseas', 'overseas'],
  ['外籍生', 'foreign'],
  ['foreign', 'foreign'],
]);

const HEADER_MAP = new Map([
  ['學號', 'studentId'],
  ['姓名', 'studentName'],
  ['獎勵類型', 'rewardType'],
  ['學年度', 'academicYear'],
  ['學期', 'semester'],
  ['狀態', 'status'],
  ['金額', 'amount'],
  ['外文系', 'foreignLanguageMajor'],
  ['系所年級', 'departmentGrade'],
  ['身份別', 'identityType'],
  ['測驗名稱', 'testName'],
  ['成績', 'testScore'],
  ['涵蓋項目', 'coveredSkills'],
  ['本次獎勵項目', 'rewardedSkills'],
  ['聽力分數', 'listeningScore'],
  ['閱讀分數', 'readingScore'],
  ['口說分數', 'speakingScore'],
  ['寫作分數', 'writingScore'],
  ['說明', 'decisionNote'],
]);

const TYPE_ORDER = { department_subsidy: 0, general: 1, bestep: 2 };

function cell(value) {
  return String(value == null ? '' : value).trim();
}

function mapHeader(header) {
  const key = cell(header).replace(/\s+/g, '');
  return HEADER_MAP.get(key) || null;
}

function parseBool(value) {
  const text = cell(value);
  if (!text) return false;
  if (['是', 'true', '1', 'y', 'yes'].includes(text.toLowerCase())) return true;
  if (['否', 'false', '0', 'n', 'no'].includes(text.toLowerCase())) return false;
  return null;
}

function parseAmount(value) {
  const text = cell(value).replace(/,/g, '');
  if (!text) return null;
  if (!/^\d+$/.test(text)) return NaN;
  const amount = Number(text);
  if (amount > 100000) return NaN;
  return amount;
}

function parseScore(value) {
  const text = cell(value);
  if (!text) return null;
  if (!/^\d+$/.test(text)) return NaN;
  const score = Number(text);
  if (score > 1000) return NaN;
  return score;
}

function normalizeRows(rawRows) {
  const errors = [];
  const rows = [];
  rawRows.forEach((raw, index) => {
    const excelRow = index + 2;
    const mapped = {};
    Object.entries(raw || {}).forEach(([header, value]) => {
      const key = mapHeader(header);
      if (key) mapped[key] = value;
    });
    const studentId = cell(mapped.studentId);
    const studentName = cell(mapped.studentName);
    const rewardText = cell(mapped.rewardType);
    if (!studentId && !studentName && !rewardText) return;
    const rewardType = TYPE_ALIASES.get(rewardText) || TYPE_ALIASES.get(rewardText.toLowerCase()) || '';
    const statusText = cell(mapped.status);
    const status = statusText
      ? (STATUS_ALIASES.get(statusText) || STATUS_ALIASES.get(statusText.toLowerCase()) || '')
      : 'approved';
    const coveredText = cell(mapped.coveredSkills);
    const coveredSkills = coveredText
      ? (COVERED_ALIASES.get(coveredText) || COVERED_ALIASES.get(coveredText.toLowerCase()) || '')
      : '';
    const rewardedText = cell(mapped.rewardedSkills);
    const rewardedSkills = rewardedText
      ? (COVERED_ALIASES.get(rewardedText) || COVERED_ALIASES.get(rewardedText.toLowerCase()) || '')
      : '';
    const identityText = cell(mapped.identityType);
    const identityType = identityText
      ? (IDENTITY_ALIASES.get(identityText) || IDENTITY_ALIASES.get(identityText.toLowerCase()) || '')
      : '';
    const foreignLanguageMajor = parseBool(mapped.foreignLanguageMajor);
    const amount = parseAmount(mapped.amount);
    const rowErrors = [];
    if (!/^[A-Za-z0-9-]{4,20}$/.test(studentId)) rowErrors.push('學號格式不正確');
    if (!studentName || studentName.length > 100) rowErrors.push('姓名為必填');
    if (!rewardType) rowErrors.push('獎勵類型請填培力英檢、一般英檢或系所補助');
    if (!/^\d{3}$/.test(cell(mapped.academicYear))) rowErrors.push('學年度請填三碼學年，例如 113');
    if (!/^[12]$/.test(cell(mapped.semester))) rowErrors.push('學期請填 1 或 2');
    if (!status) rowErrors.push('狀態無法辨識');
    if (Number.isNaN(amount)) rowErrors.push('金額請填 0 到 100000 的整數');
    if (foreignLanguageMajor == null) rowErrors.push('外文系請填是或否');
    if (identityText && !identityType) rowErrors.push('身份別請填一般生、僑生或外籍生');
    if (coveredText && !coveredSkills) rowErrors.push('涵蓋項目請填聽讀、說寫或四項');
    if (rewardedText && !rewardedSkills) rowErrors.push('本次獎勵項目請填聽讀、說寫或四項');
    if (status === 'rejected' && !cell(mapped.decisionNote)) rowErrors.push('不合格請填說明，學生會看到這段原因');
    const scores = {
      listening: parseScore(mapped.listeningScore),
      reading: parseScore(mapped.readingScore),
      speaking: parseScore(mapped.speakingScore),
      writing: parseScore(mapped.writingScore),
    };
    if (Object.values(scores).some((score) => Number.isNaN(score))) {
      rowErrors.push('分數請填 0 到 1000 的整數');
    }
    if (rowErrors.length) {
      errors.push({ row: excelRow, message: rowErrors.join('；') });
      return;
    }
    rows.push({
      excelRow,
      studentId,
      studentName,
      rewardType,
      academicYear: cell(mapped.academicYear),
      semester: cell(mapped.semester),
      status,
      amount,
      foreignLanguageMajor: foreignLanguageMajor === true,
      departmentGrade: cell(mapped.departmentGrade).slice(0, 120) || null,
      identityType: identityType || null,
      testName: cell(mapped.testName).slice(0, 120) || null,
      testScore: cell(mapped.testScore).slice(0, 40) || null,
      coveredSkills: coveredSkills || null,
      rewardedSkills: rewardedSkills || null,
      listeningScore: scores.listening,
      readingScore: scores.reading,
      speakingScore: scores.speaking,
      writingScore: scores.writing,
      decisionNote: cell(mapped.decisionNote).slice(0, 500) || null,
    });
  });
  return { rows, errors };
}

function planImport(parsedRows, existingByStudent) {
  const errors = [];
  const planned = [];
  const working = new Map();
  existingByStudent.forEach((records, studentId) => {
    working.set(studentId, records.map((record) => ({ ...record })));
  });
  const ordered = [...parsedRows].sort((a, b) => {
    const typeDiff = (TYPE_ORDER[a.rewardType] ?? 9) - (TYPE_ORDER[b.rewardType] ?? 9);
    if (typeDiff) return typeDiff;
    return a.excelRow - b.excelRow;
  });
  for (const row of ordered) {
    const prior = working.get(row.studentId) || [];
    const verdict = evaluateHistorical(row, prior);
    if (!verdict.ok) {
      errors.push({ row: row.excelRow, message: verdict.reasons.join(' ') });
      continue;
    }
    const record = {
      ...row,
      rewardedSkills: verdict.rewardedSkills,
      departmentSubsidy: row.rewardType === 'department_subsidy',
      source: 'import',
    };
    planned.push(record);
    const next = prior.concat([record]);
    working.set(row.studentId, next);
  }
  return { planned, errors };
}

const TEMPLATE_HEADERS = [
  '學號',
  '姓名',
  '獎勵類型',
  '學年度',
  '學期',
  '狀態',
  '金額',
  '外文系',
  '系所年級',
  '身份別',
  '測驗名稱',
  '成績',
  '涵蓋項目',
  '本次獎勵項目',
  '聽力分數',
  '閱讀分數',
  '口說分數',
  '寫作分數',
  '說明',
];

const TEMPLATE_NOTES = [
  ['欄位', '填法'],
  ['獎勵類型', '培力英檢、一般英檢、系所補助'],
  ['狀態', '已收件、審查合格、不合格、已送出納。空白視為審查合格'],
  ['涵蓋項目', '一般英檢必填：聽讀、說寫、四項'],
  ['本次獎勵項目', '培力英檢可空白。空白時依既有紀錄判斷是四項或折半的那一組'],
  ['外文系', '是或否'],
  ['說明', '不合格時必填，學生看得到'],
  ['分數', '舊資料可以空白。新申請仍要在系統裡檢查門檻'],
];

module.exports = {
  TEMPLATE_HEADERS,
  TEMPLATE_NOTES,
  normalizeRows,
  planImport,
};
