'use strict';

const { normalizeExamTypeCode } = require('../utils/englishTestExamType');
const { applyHistoricalScoreRegistration } = require('../utils/bestepScoreRegistrationPolicy');

const MIN_GROUP_SIZE = 5;
const UNLABELED = '未提供';
const NO_PRIOR = '沒有先前同科成績';
const PRIOR_UNANSWERED = '先前未作答';
const PRIOR_WITHOUT_LEVEL = '有分數但沒有等級';
const ENROLLED = '有修課';
const NOT_ENROLLED = '沒有修課';

const FACTOR_NOTE = '這四項把這次有作答的人分組，比較該科原始分平均，以及達 B2 以上的人數。0 分且沒有等級視為未作答，不計入。未滿 5 人的組別只顯示人數。這是對照，不能當成這些因素造成成績高低的證明。';

const CEFR_LEVELS = ['A1', 'A1+', 'A2', 'A2+', 'B1', 'B1+', 'B2', 'B2+', 'C1', 'C1+', 'C2', 'C2+'];
const B2_OR_ABOVE = new Set(['B2', 'B2+', 'C1', 'C1+', 'C2', 'C2+']);
const GRADE_ORDER = ['一年級', '二年級', '三年級', '四年級以上'];
const PRIOR_ORDER = [PRIOR_UNANSWERED, ...CEFR_LEVELS, PRIOR_WITHOUT_LEVEL, NO_PRIOR];

const SKILLS = [
  { key: 'listening', code: 'L', label: '聽力', scoreField: 'listeningScore', levelField: 'listeningLevel', scoreMax: 140 },
  { key: 'reading', code: 'R', label: '閱讀', scoreField: 'readingScore', levelField: 'readingLevel', scoreMax: 140 },
  { key: 'speaking', code: 'S', label: '口說', scoreField: 'speakingScore', levelField: 'speakingLevel', scoreMax: 360 },
  { key: 'writing', code: 'W', label: '寫作', scoreField: 'writingScore', levelField: 'writingLevel', scoreMax: 360 },
];

function trimText(value) {
  if (value == null) return '';
  return String(value).trim();
}

function foldStudentKey(studentId) {
  const raw = trimText(studentId);
  if (!raw) return null;
  return raw.toUpperCase();
}

function semesterSortKey(semester) {
  const value = trimText(semester);
  const match = value.match(/^(\d+)-(\d+)$/);
  if (!match) return value;
  return `${match[1].padStart(4, '0')}-${match[2].padStart(2, '0')}`;
}

function parseStoredScore(value) {
  if (value == null) return null;
  if (typeof value === 'string' && trimText(value) === '') return null;
  const numeric = typeof value === 'number'
    ? value
    : Number(String(value).replace(/,/g, '').trim());
  return Number.isFinite(numeric) ? numeric : null;
}

function isSuccessStatus(status) {
  const value = trimText(status).toLowerCase();
  return value === 'success' || value === 'registered_success';
}

function componentsForExamType(examType) {
  const code = normalizeExamTypeCode(examType);
  if (code === 'LRSW') return ['L', 'R', 'S', 'W'];
  if (code === 'LR') return ['L', 'R'];
  if (code === 'SW') return ['S', 'W'];
  return [];
}

function cleanLabel(value) {
  return trimText(value).replace(/\s+/g, ' ');
}

function normalizeGrade(value) {
  const text = cleanLabel(value);
  if (!text) return '';
  if (GRADE_ORDER.includes(text)) return text;
  if (/^四年級/.test(text)) return '四年級以上';
  const numeric = Number(text);
  if (numeric === 1) return '一年級';
  if (numeric === 2) return '二年級';
  if (numeric === 3) return '三年級';
  if (Number.isFinite(numeric) && numeric >= 4 && numeric <= 12) return '四年級以上';
  return text;
}

function normalizeLevel(value) {
  return trimText(value).toUpperCase().replace(/＋/g, '+');
}

function rowsByStudent(rows, semester) {
  const map = new Map();
  (rows || []).forEach((row) => {
    if (semester && trimText(row && row.semester) !== semester && trimText(row && row.semesterId) !== semester) return;
    const key = foldStudentKey(row && row.studentId);
    if (!key) return;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(row);
  });
  return map;
}

function collisionKeys(rows, semester) {
  const keys = new Set();
  rowsByStudent(rows, semester).forEach((list, key) => {
    const rawIds = new Set(list.map((row) => trimText(row.studentId)));
    if (rawIds.size > 1) keys.add(key);
  });
  return keys;
}

function agreedValue(rows, normalize) {
  const values = new Set();
  (rows || []).forEach((row) => {
    const value = normalize(row);
    if (value) values.add(value);
  });
  if (values.size !== 1) return '';
  return [...values][0];
}

function firstAgreed(sources, normalize) {
  for (const rows of sources) {
    const value = agreedValue(rows, normalize);
    if (value) return value;
  }
  return '';
}

function createBucket(key, label) {
  return { key, label, count: 0, scoreSum: 0, b2OrAboveCount: 0 };
}

function sealBucket(bucket) {
  if (bucket.count === 0) {
    return {
      key: bucket.key,
      label: bucket.label,
      count: 0,
      meanScore: null,
      b2OrAboveCount: null,
      suppressed: false,
    };
  }
  const suppressed = bucket.count < MIN_GROUP_SIZE;
  return {
    key: bucket.key,
    label: bucket.label,
    count: bucket.count,
    meanScore: suppressed ? null : Number((bucket.scoreSum / bucket.count).toFixed(1)),
    b2OrAboveCount: suppressed ? null : bucket.b2OrAboveCount,
    suppressed,
  };
}

function addAttempt(bucket, score, level) {
  bucket.count += 1;
  bucket.scoreSum += score;
  if (B2_OR_ABOVE.has(level)) bucket.b2OrAboveCount += 1;
}

function bucketMap(order) {
  const map = new Map();
  order.forEach((label) => map.set(label, createBucket(label, label)));
  return map;
}

function takeBucket(map, label) {
  if (!map.has(label)) map.set(label, createBucket(label, label));
  return map.get(label);
}

function orderedGroups(map, order, trailing) {
  const labels = [];
  order.forEach((label) => {
    if (map.has(label) && map.get(label).count > 0) labels.push(label);
  });
  [...map.keys()]
    .filter((label) => !order.includes(label) && label !== trailing && map.get(label).count > 0)
    .sort((left, right) => left.localeCompare(right, 'zh-Hant'))
    .forEach((label) => labels.push(label));
  if (trailing && map.has(trailing) && map.get(trailing).count > 0 && !labels.includes(trailing)) {
    labels.push(trailing);
  }
  return labels.map((label) => sealBucket(map.get(label)));
}

function countGroups(map, trailing) {
  return [...map.values()]
    .filter((bucket) => bucket.count > 0)
    .sort((left, right) => {
      if (left.label === trailing) return 1;
      if (right.label === trailing) return -1;
      return right.count - left.count || left.label.localeCompare(right.label, 'zh-Hant');
    })
    .map(sealBucket);
}

function priorLabel(row, skill) {
  const score = parseStoredScore(row[skill.scoreField]);
  if (score == null) return null;
  const level = normalizeLevel(row[skill.levelField]);
  if (!level && score === 0) return PRIOR_UNANSWERED;
  if (!level || !CEFR_LEVELS.includes(level)) return PRIOR_WITHOUT_LEVEL;
  return level;
}

function isUnanswered(row, skill) {
  const level = normalizeLevel(row[skill.levelField]);
  const score = parseStoredScore(row[skill.scoreField]);
  return !level && score === 0;
}

function emptyResult(status, semester) {
  return {
    status,
    semester: trimText(semester),
    note: FACTOR_NOTE,
    minGroupSize: MIN_GROUP_SIZE,
    skills: {},
  };
}

function buildExamFactors({
  semester,
  registrations = [],
  scores = [],
  classMemberships = [],
  students = [],
  enrollments = [],
} = {}) {
  const requested = trimText(semester);
  if (!requested || requested === 'all') return emptyResult('needs_single_semester', requested || 'all');

  const registrationRows = (registrations || []).filter((row) => trimText(row.semester) === requested);
  const scoreRows = (scores || []).filter((row) => trimText(row.semester) === requested);
  if (scoreRows.length === 0) return emptyResult('no_import', requested);

  const effectiveRegistrations = applyHistoricalScoreRegistration(registrationRows, scoreRows);
  const registrationCollisions = collisionKeys(effectiveRegistrations, requested);
  const scoreCollisions = collisionKeys(scoreRows, requested);
  const blocked = new Set([...registrationCollisions, ...scoreCollisions]);

  const eligibleBySkill = { L: new Set(), R: new Set(), S: new Set(), W: new Set() };
  const successExamKeys = new Set();
  effectiveRegistrations.forEach((row) => {
    if (!isSuccessStatus(row.status)) return;
    const key = foldStudentKey(row.studentId);
    if (!key || registrationCollisions.has(key)) return;
    const components = componentsForExamType(row.examType);
    if (components.length === 0) return;
    successExamKeys.add(key);
    components.forEach((skill) => eligibleBySkill[skill].add(key));
  });

  const latestByStudent = new Map();
  scoreRows.forEach((row) => {
    const key = foldStudentKey(row.studentId);
    if (!key || blocked.has(key) || !successExamKeys.has(key)) return;
    latestByStudent.set(key, row);
  });

  const registrationsByStudent = rowsByStudent(registrationRows, requested);
  const classesByStudent = rowsByStudent(classMemberships, requested);
  const studentsByKey = rowsByStudent(students);
  const enrolledKeys = new Set();
  (enrollments || []).forEach((row) => {
    const key = foldStudentKey(row.studentId);
    if (!key) return;
    if (trimText(row.enrollmentStatus).toLowerCase() === 'withdrawn') return;
    enrolledKeys.add(key);
  });
  const courseReady = (enrollments || []).length > 0;

  const scoresByStudent = new Map();
  (scores || []).forEach((row) => {
    const key = foldStudentKey(row && row.studentId);
    if (!key) return;
    if (!scoresByStudent.has(key)) scoresByStudent.set(key, []);
    scoresByStudent.get(key).push(row);
  });
  const targetKey = semesterSortKey(requested);
  const ambiguousPrior = new Set();
  const priorRowsBySemester = new Map();
  (scores || []).forEach((row) => {
    const rowSemester = trimText(row && row.semester);
    if (!rowSemester || semesterSortKey(rowSemester) >= targetKey) return;
    if (!priorRowsBySemester.has(rowSemester)) priorRowsBySemester.set(rowSemester, []);
    priorRowsBySemester.get(rowSemester).push(row);
  });
  priorRowsBySemester.forEach((rows, rowSemester) => {
    collisionKeys(rows, rowSemester).forEach((key) => ambiguousPrior.add(`${rowSemester}|${key}`));
  });

  const skills = {};
  SKILLS.forEach((skill) => {
    const overall = createBucket('overall', '這次有作答');
    let excludedUnanswered = 0;
    const prior = bucketMap(PRIOR_ORDER);
    const grades = bucketMap([...GRADE_ORDER, UNLABELED]);
    const departments = bucketMap([UNLABELED]);
    const courses = bucketMap([ENROLLED, NOT_ENROLLED]);

    latestByStudent.forEach((row, key) => {
      if (!eligibleBySkill[skill.code].has(key)) return;
      const score = parseStoredScore(row[skill.scoreField]);
      if (score == null) return;
      if (isUnanswered(row, skill)) {
        excludedUnanswered += 1;
        return;
      }
      const level = normalizeLevel(row[skill.levelField]);
      addAttempt(overall, score, level);

      const history = (scoresByStudent.get(key) || [])
        .filter((priorRow) => {
          const rowSemester = trimText(priorRow.semester);
          if (!rowSemester || semesterSortKey(rowSemester) >= targetKey) return false;
          if (ambiguousPrior.has(`${rowSemester}|${key}`)) return false;
          return parseStoredScore(priorRow[skill.scoreField]) != null;
        })
        .sort((left, right) => semesterSortKey(trimText(right.semester)).localeCompare(semesterSortKey(trimText(left.semester)), 'en'));
      const previous = history[0];
      addAttempt(takeBucket(prior, previous ? priorLabel(previous, skill) : NO_PRIOR), score, level);

      const registrationMatches = registrationsByStudent.get(key) || [];
      const successRows = registrationMatches.filter((item) => isSuccessStatus(item.status));
      const otherRows = registrationMatches.filter((item) => !isSuccessStatus(item.status));
      const classRows = classesByStudent.get(key) || [];
      const studentRows = studentsByKey.get(key) || [];
      const gradeLabel = firstAgreed(
        [successRows, otherRows, classRows, studentRows],
        (item) => normalizeGrade(item.grade),
      ) || UNLABELED;
      const departmentLabel = firstAgreed(
        [successRows, otherRows, classRows, studentRows],
        (item) => cleanLabel(item.department || item.departmentName),
      ) || UNLABELED;
      addAttempt(takeBucket(grades, gradeLabel), score, level);
      addAttempt(takeBucket(departments, departmentLabel), score, level);
      if (courseReady) {
        addAttempt(takeBucket(courses, enrolledKeys.has(key) ? ENROLLED : NOT_ENROLLED), score, level);
      }
    });

    const gradeGroups = orderedGroups(grades, GRADE_ORDER, UNLABELED);
    const departmentGroups = countGroups(departments, UNLABELED);
    const priorGroups = orderedGroups(prior, PRIOR_ORDER, NO_PRIOR);
    skills[skill.key] = {
      label: skill.label,
      scoreMax: skill.scoreMax,
      examineeCount: overall.count,
      excludedUnanswered,
      meanScore: sealBucket(overall).meanScore,
      b2OrAboveCount: sealBucket(overall).b2OrAboveCount,
      suppressed: sealBucket(overall).suppressed,
      factors: {
        priorLevel: {
          label: '先前同科成績',
          note: '分組用更早一次、該科有分數的培力 CEFR。那一次若是 0 分且沒有等級，標成先前未作答。表內平均是這一次的原始分。沒有更早成績的人單獨一組。',
          labeledCount: priorGroups.filter((group) => group.label !== NO_PRIOR).reduce((sum, group) => sum + group.count, 0),
          unlabeledCount: prior.get(NO_PRIOR).count,
          groups: priorGroups,
        },
        grade: {
          label: '年級',
          note: '先用這次報名表，沒有再看當學期班級名冊，最後用學生主檔目前的年級。主檔不是考試當時的年級。',
          labeledCount: gradeGroups.filter((group) => group.label !== UNLABELED).reduce((sum, group) => sum + group.count, 0),
          unlabeledCount: grades.get(UNLABELED).count,
          groups: gradeGroups,
        },
        department: {
          label: '系所',
          note: '先用這次報名表，沒有再看當學期班級名冊，最後用學生主檔目前的系所。名稱沿用來源原文。',
          labeledCount: departmentGroups.filter((group) => group.label !== UNLABELED).reduce((sum, group) => sum + group.count, 0),
          unlabeledCount: departments.get(UNLABELED).count,
          groups: departmentGroups,
        },
        course: courseReady
          ? {
              status: 'ready',
              label: '當學期修課',
              note: '有修課是這學期選課紀錄裡，狀態不是退選的列。退選，或沒有選課列，都算沒有修課。',
              labeledCount: overall.count,
              unlabeledCount: 0,
              groups: [ENROLLED, NOT_ENROLLED].map((label) => sealBucket(courses.get(label))),
            }
          : {
              status: 'no_import',
              label: '當學期修課',
              note: '這個學期沒有選課匯入，無法判斷有沒有修課。',
              labeledCount: 0,
              unlabeledCount: overall.count,
              groups: [],
            },
      },
    };
  });

  return {
    status: 'ready',
    semester: requested,
    note: FACTOR_NOTE,
    minGroupSize: MIN_GROUP_SIZE,
    skills,
  };
}

async function loadExamFactors({ semester, registrations = [], scores = [] } = {}) {
  const requested = trimText(semester);
  if (!requested || requested === 'all') {
    return buildExamFactors({ semester: requested || 'all' });
  }
  const { ClassMembership, CourseEnrollment, Student } = require('../models');
  const { Op } = require('sequelize');
  const studentIds = [...new Set(
    (scores || [])
      .filter((row) => trimText(row.semester) === requested)
      .map((row) => trimText(row.studentId))
      .filter(Boolean),
  )];
  const [classMemberships, enrollments, students] = await Promise.all([
    ClassMembership.findAll({
      where: { semester: requested },
      attributes: ['studentId', 'semester', 'grade', 'department'],
      raw: true,
    }),
    CourseEnrollment.findAll({
      where: { semesterId: requested },
      attributes: ['studentId', 'enrollmentStatus'],
      raw: true,
    }),
    studentIds.length
      ? Student.findAll({
          where: { studentId: { [Op.in]: studentIds } },
          attributes: ['studentId', 'grade', 'departmentName'],
          raw: true,
        })
      : [],
  ]);
  return buildExamFactors({
    semester: requested,
    registrations,
    scores,
    classMemberships,
    students,
    enrollments,
  });
}

module.exports = {
  MIN_GROUP_SIZE,
  FACTOR_NOTE,
  buildExamFactors,
  loadExamFactors,
};
