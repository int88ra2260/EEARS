'use strict';

/** 這個學期起（含）成績匯入與分析仍要求報名成功。更早的學期用成績列代表報名成功。 */
const REGISTRATION_REQUIRED_FROM = '115-1';

function trimText(value) {
  if (value == null) return '';
  return String(value).trim();
}

function semesterSortKey(semester) {
  const value = trimText(semester);
  const match = value.match(/^(\d+)-(\d+)$/);
  if (!match) return value;
  return `${match[1].padStart(4, '0')}-${match[2].padStart(2, '0')}`;
}

function scoreStandsInForRegistration(semester) {
  const value = trimText(semester);
  if (!/^\d+-\d+$/.test(value)) return false;
  return semesterSortKey(value) < semesterSortKey(REGISTRATION_REQUIRED_FROM);
}

function foldStudentKey(studentId) {
  const raw = trimText(studentId);
  if (!raw) return null;
  return raw.toUpperCase();
}

function isSuccessStatus(status) {
  const value = trimText(status).toLowerCase();
  return value === 'success' || value === 'registered_success';
}

function skillPresent(row, scoreField, levelField) {
  if (trimText(row && row[levelField])) return true;
  const raw = row ? row[scoreField] : null;
  if (raw == null || trimText(raw) === '') return false;
  const numeric = Number(String(raw).replace(/,/g, '').trim());
  return Number.isFinite(numeric);
}

/**
 * 聽讀與說寫兩邊都有分數或等級時視為四項全考。
 * 只有聽讀一側是 LR，只有說寫一側是 SW。
 */
function inferExamTypeFromScoreRow(row) {
  const listeningReading = skillPresent(row, 'listeningScore', 'listeningLevel')
    || skillPresent(row, 'readingScore', 'readingLevel');
  const speakingWriting = skillPresent(row, 'speakingScore', 'speakingLevel')
    || skillPresent(row, 'writingScore', 'writingLevel');
  if (listeningReading && speakingWriting) return 'LRSW';
  if (listeningReading) return 'LR';
  if (speakingWriting) return 'SW';
  return null;
}

function rawIdsByKey(rows, semester) {
  const map = new Map();
  (rows || []).forEach((row) => {
    if (trimText(row && row.semester) !== semester) return;
    const key = foldStudentKey(row.studentId);
    if (!key) return;
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(trimText(row.studentId));
  });
  return map;
}

function collisionKeys(rows, semester) {
  const keys = new Set();
  rawIdsByKey(rows, semester).forEach((ids, key) => {
    if (ids.size > 1) keys.add(key);
  });
  return keys;
}

/**
 * 分析用的報名列。115-1 之前若已有成績、且沒有報名成功列，補一筆只存在於讀取結果的成功列。
 * 不改資料庫裡的報名狀態。學號大小寫撞在一起的列維持原樣。
 */
function applyHistoricalScoreRegistration(registrations, scores) {
  const sourceRegistrations = registrations || [];
  const sourceScores = scores || [];
  const semesters = new Set();
  sourceScores.forEach((row) => {
    const semester = trimText(row && row.semester);
    if (scoreStandsInForRegistration(semester)) semesters.add(semester);
  });
  if (semesters.size === 0) return sourceRegistrations.slice();

  const scoreRowBySemester = new Map();
  sourceScores.forEach((row) => {
    const semester = trimText(row && row.semester);
    if (!semesters.has(semester)) return;
    const key = foldStudentKey(row.studentId);
    if (!key) return;
    if (!scoreRowBySemester.has(semester)) scoreRowBySemester.set(semester, new Map());
    const bucket = scoreRowBySemester.get(semester);
    if (!bucket.has(key)) bucket.set(key, row);
  });

  const covered = new Set();
  semesters.forEach((semester) => {
    const collisions = new Set([
      ...collisionKeys(sourceRegistrations, semester),
      ...collisionKeys(sourceScores, semester),
    ]);
    sourceRegistrations.forEach((row) => {
      if (trimText(row.semester) !== semester || !isSuccessStatus(row.status)) return;
      const key = foldStudentKey(row.studentId);
      if (!key || collisions.has(key)) return;
      covered.add(`${semester}|${key}`);
    });
  });

  const kept = [];
  sourceRegistrations.forEach((row) => {
    const semester = trimText(row.semester);
    const key = foldStudentKey(row.studentId);
    const collisions = semesters.has(semester)
      ? new Set([...collisionKeys(sourceRegistrations, semester), ...collisionKeys(sourceScores, semester)])
      : new Set();
    const hasScore = key && scoreRowBySemester.get(semester)?.has(key);
    if (semesters.has(semester) && hasScore && !isSuccessStatus(row.status) && !collisions.has(key)) {
      return;
    }
    kept.push(row);
  });

  semesters.forEach((semester) => {
    const collisions = new Set([
      ...collisionKeys(sourceRegistrations, semester),
      ...collisionKeys(sourceScores, semester),
    ]);
    const bucket = scoreRowBySemester.get(semester) || new Map();
    bucket.forEach((scoreRow, key) => {
      if (covered.has(`${semester}|${key}`) || collisions.has(key)) return;
      const examType = inferExamTypeFromScoreRow(scoreRow);
      if (!examType) return;
      kept.push({
        studentId: trimText(scoreRow.studentId).toUpperCase(),
        semester,
        status: 'success',
        examType,
        scoreBackedRegistration: true,
      });
    });
  });

  return kept;
}

module.exports = {
  REGISTRATION_REQUIRED_FROM,
  scoreStandsInForRegistration,
  inferExamTypeFromScoreRow,
  applyHistoricalScoreRegistration,
};
