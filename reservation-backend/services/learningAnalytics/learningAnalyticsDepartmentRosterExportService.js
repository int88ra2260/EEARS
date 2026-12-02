'use strict';

const archiver = require('archiver');
const ExcelJS = require('exceljs');
const { Op } = require('sequelize');
const { EtEnrollmentSnapshot, LjAnalyticStudent } = require('../../models');
const { getCurrentSemester } = require('../../utils/semesterConstants');
const {
  formatTimestampForFilename,
  sanitizeFilenameSegment,
} = require('../../utils/reportExportFilename');
const { resolveLatestSnapshotVersion } = require('../learningJourney/analytics/timelineReadService');
const { loadNames } = require('./learningAnalyticsB1PlusService');
const {
  applyEvidenceQualityFilter,
  buildStudentWhere,
} = require('./learningAnalyticsFilterUtils');
const { resolveGroupKey } = require('./learningAnalyticsCohortServiceHelpers');
const { parseGradeNumber } = require('./kpiPopulationUtils');
const { studentIdAllowList } = require('./workingSetIds');

const ID_CHUNK = 800;
const GRADE_LABELS = { 1: '大一', 2: '大二', 3: '大三', 4: '大四', 5: '大五', 6: '大六', 7: '大七' };
const SHEET_COLUMNS = [
  { header: '學號', key: 'studentId', width: 14 },
  { header: '姓名', key: 'studentName', width: 12 },
  { header: '學院', key: 'college', width: 16 },
  { header: '系所', key: 'department', width: 18 },
  { header: '入學年度', key: 'cohort', width: 12 },
  { header: '年級', key: 'grade', width: 10 },
  { header: '目前最佳 CEFR', key: 'bestCefr', width: 16 },
  { header: '最後考試日', key: 'lastExamDate', width: 14 },
];

function flagged(value) {
  return value === true || value === 1 || value === '1' || value === 'true';
}

function classifyExamStatus(student) {
  if (!flagged(student?.hasValidExam)) return 'no_exam';
  if (flagged(student?.isB2plus)) return 'b2_plus';
  return 'below_b2';
}

function gradeLabel(raw) {
  const text = String(raw || '').trim();
  if (!text) return '';
  const gradeNo = parseGradeNumber(text);
  if (gradeNo == null) return text;
  return GRADE_LABELS[gradeNo] || text;
}

function formatDate(value) {
  if (!value) return '';
  if (typeof value === 'string') return value.slice(0, 10);
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${value.getFullYear()}-${month}-${day}`;
  }
  return String(value).slice(0, 10);
}

function sanitizeDepartmentFileBase(value) {
  const forbidden = new Set(['\\', '/', ':', '*', '?', '"', '<', '>', '|']);
  const cleaned = Array.from(String(value || '未分類'), (char) => {
    const code = char.codePointAt(0);
    if (code < 32 || forbidden.has(char)) return '_';
    return char;
  }).join('')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '')
    .slice(0, 80);
  return cleaned || '未分類';
}

function departmentFileName(department, college, used) {
  const base = sanitizeDepartmentFileBase(department);
  let name = `${base}.xlsx`;
  if (used.has(name)) {
    const withCollege = sanitizeDepartmentFileBase(college ? `${department}_${college}` : `${department}_2`);
    name = `${withCollege}.xlsx`;
    let n = 2;
    while (used.has(name)) {
      name = `${sanitizeDepartmentFileBase(`${withCollege}_${n}`)}.xlsx`;
      n += 1;
    }
  }
  used.add(name);
  return name;
}

function presentStudent(student, names, grades) {
  const id = String(student.studentId || '').trim();
  const key = id.toUpperCase();
  const hasExam = flagged(student.hasValidExam);
  return {
    studentId: id,
    studentName: names.get(key) || '',
    college: student.college || '',
    department: resolveGroupKey(student, 'department'),
    cohort: student.cohort || '',
    grade: gradeLabel(grades.get(key)),
    bestCefr: hasExam ? (student.bestCefr || '') : '',
    lastExamDate: hasExam ? formatDate(student.lastExamDate) : '',
  };
}

function byStudentId(a, b) {
  return String(a.studentId || '').localeCompare(String(b.studentId || ''), 'zh-Hant');
}

function groupDepartmentRosters(students, { names = new Map(), grades = new Map() } = {}) {
  const byDept = new Map();
  for (const student of students || []) {
    const department = resolveGroupKey(student, 'department');
    if (!byDept.has(department)) {
      byDept.set(department, {
        department,
        college: student.college || '',
        noExam: [],
        belowB2: [],
        b2Plus: [],
        flaggedB2WithoutExam: 0,
      });
    }
    const bucket = byDept.get(department);
    const row = presentStudent(student, names, grades);
    const status = classifyExamStatus(student);
    if (status === 'no_exam') {
      bucket.noExam.push(row);
      if (flagged(student.isB2plus)) bucket.flaggedB2WithoutExam += 1;
    } else if (status === 'b2_plus') {
      bucket.b2Plus.push(row);
    } else {
      bucket.belowB2.push(row);
    }
  }

  const used = new Set();
  return [...byDept.values()]
    .sort((a, b) => a.department.localeCompare(b.department, 'zh-Hant'))
    .map((group) => ({
      ...group,
      noExam: group.noExam.sort(byStudentId),
      belowB2: group.belowB2.sort(byStudentId),
      b2Plus: group.b2Plus.sort(byStudentId),
      fileName: departmentFileName(group.department, group.college, used),
    }));
}

function addRosterSheet(workbook, title, rows) {
  const sheet = workbook.addWorksheet(title);
  sheet.columns = SHEET_COLUMNS;
  for (const row of rows) sheet.addRow(row);
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  sheet.autoFilter = { from: 'A1', to: 'H1' };
  return sheet;
}

function buildDepartmentWorkbook(group, context = {}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'EEARS';
  wb.created = new Date();
  const total = group.noExam.length + group.belowB2.length + group.b2Plus.length;
  const meta = wb.addWorksheet('說明');
  meta.columns = [
    { header: '項目', key: 'key', width: 28 },
    { header: '內容', key: 'value', width: 88 },
  ];
  const notes = [
    ['系所', group.department],
    ['資料版本', context.snapshotVersion || ''],
    ['學院篩選', context.college || '全部'],
    ['系所篩選', context.department || '全部'],
    ['入學年度', context.cohort || '全部'],
    ['學生範圍', context.workingSetCount
      ? '頁面帶入的跨頁名單。這份檔只含其中屬於這個系所、且符合目前篩選的人。'
      : '目前篩選的全部學生'],
    ['年級來源', context.gradeSemester
      ? `${context.gradeSemester} 在學名冊。名冊上沒有年級的人，年級留白。`
      : '目前沒有學期名冊可對年級。'],
    ['學生數', total],
    ['沒有英檢成績', group.noExam.length],
    ['有成績未達 B2', group.belowB2.length],
    ['有成績且 B2 以上', group.b2Plus.length],
    ['快照標成達 B2 但沒有有效英檢', group.flaggedB2WithoutExam],
    ['沒有英檢成績的用途', '這張名單是還沒有有效英檢紀錄的學生，可轉給系所承辦協助收集。'],
    ['有成績未達 B2 的意思', '已有有效英檢，分析快照尚未標成達 B2。'],
    ['有成績且 B2 以上的意思', '已有有效英檢，且分析快照已達 B2（含 B2）。'],
    ['三張名單', '三張名單的人數加總等於這個系所在此範圍的學生數。'],
    ['達標定義', 'B2 以分析快照的標記為準，是 CEFR 達標，不是學期名冊的 B2 KPI。'],
  ];
  for (const [key, value] of notes) meta.addRow({ key, value });
  meta.getRow(1).font = { bold: true };

  addRosterSheet(wb, '沒有英檢成績', group.noExam);
  addRosterSheet(wb, '有成績未達B2', group.belowB2);
  addRosterSheet(wb, '有成績B2以上', group.b2Plus);
  return wb;
}

function zipBuffers(entries) {
  return new Promise((resolve, reject) => {
    const archive = archiver('zip', { zlib: { level: 9 } });
    const chunks = [];
    archive.on('data', (chunk) => chunks.push(chunk));
    archive.on('warning', (err) => {
      if (err.code !== 'ENOENT') reject(err);
    });
    archive.on('error', reject);
    archive.on('end', () => resolve(Buffer.concat(chunks)));
    for (const entry of entries) {
      archive.append(entry.buffer, { name: entry.name });
    }
    archive.finalize();
  });
}

async function buildDepartmentExamRosterArchive({
  students,
  names = new Map(),
  grades = new Map(),
  snapshotVersion = '',
  gradeSemester = '',
  filters = {},
}) {
  const groups = groupDepartmentRosters(students, { names, grades });
  if (!groups.length) {
    const error = new Error('目前篩選沒有學生，沒有系所名單可下載。');
    error.status = 400;
    error.code = 'EMPTY_DEPARTMENT_ROSTER';
    throw error;
  }
  const context = {
    snapshotVersion,
    gradeSemester,
    college: filters.college || '',
    department: filters.department || '',
    cohort: filters.cohort || '',
    workingSetCount: filters.workingSetCount || 0,
  };
  const entries = [];
  for (const group of groups) {
    const workbook = buildDepartmentWorkbook(group, context);
    const buffer = await workbook.xlsx.writeBuffer();
    entries.push({ name: group.fileName, buffer: Buffer.from(buffer) });
  }
  return {
    buffer: await zipBuffers(entries),
    fileName: `EEARS_LA_dept_exam_roster_${sanitizeFilenameSegment(snapshotVersion, 'snapshot').slice(0, 40)}_${formatTimestampForFilename()}.zip`,
    departmentCount: groups.length,
    rowCount: students.length,
    fileNames: entries.map((entry) => entry.name),
  };
}

async function loadNamesChunked(studentIds) {
  const names = new Map();
  for (let index = 0; index < studentIds.length; index += ID_CHUNK) {
    const part = await loadNames(studentIds.slice(index, index + ID_CHUNK));
    for (const [id, name] of part) names.set(id, name);
  }
  return names;
}

async function loadGradeByStudentId(semesterId, studentIds) {
  const grades = new Map();
  const semester = String(semesterId || '').trim();
  if (!semester || !studentIds.length) return grades;
  const wanted = new Set(studentIds.map((id) => String(id || '').trim().toUpperCase()).filter(Boolean));
  for (let index = 0; index < studentIds.length; index += ID_CHUNK) {
    const slice = studentIds.slice(index, index + ID_CHUNK);
    const snaps = await EtEnrollmentSnapshot.findAll({
      where: { semesterId: semester, isActive: true, studentId: { [Op.in]: slice } },
      attributes: ['studentId', 'grade'],
      raw: true,
    });
    for (const snap of snaps) {
      const id = String(snap.studentId || '').trim().toUpperCase();
      if (!id || !wanted.has(id) || grades.has(id)) continue;
      grades.set(id, snap.grade);
    }
  }
  return grades;
}

async function buildDepartmentExamRosterExport(query = {}) {
  const requested = String(query.snapshot_version || query.snapshotVersion || '').trim();
  const snapshotVersion = requested || await resolveLatestSnapshotVersion();
  const studentsRaw = await LjAnalyticStudent.findAll({
    where: buildStudentWhere(query, snapshotVersion),
    attributes: [
      'studentId',
      'college',
      'department',
      'cohort',
      'hasValidExam',
      'isB2plus',
      'bestCefr',
      'lastExamDate',
    ],
    raw: true,
  });
  const students = applyEvidenceQualityFilter(studentsRaw, query);
  const carried = studentIdAllowList(query.student_ids || query.studentIds);
  const gradeSemester = String(getCurrentSemester() || '').trim();
  const studentIds = students.map((student) => student.studentId).filter(Boolean);
  const [names, grades] = await Promise.all([
    loadNamesChunked(studentIds),
    loadGradeByStudentId(gradeSemester, studentIds),
  ]);
  const archived = await buildDepartmentExamRosterArchive({
    students,
    names,
    grades,
    snapshotVersion,
    gradeSemester,
    filters: {
      college: query.college,
      department: query.department,
      cohort: query.cohort,
      workingSetCount: carried ? carried.length : 0,
    },
  });
  return { ...archived, snapshotVersion };
}

module.exports = {
  classifyExamStatus,
  groupDepartmentRosters,
  buildDepartmentWorkbook,
  buildDepartmentExamRosterArchive,
  buildDepartmentExamRosterExport,
};
