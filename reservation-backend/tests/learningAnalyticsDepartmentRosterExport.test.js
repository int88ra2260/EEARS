'use strict';

const ExcelJS = require('exceljs');
const {
  classifyExamStatus,
  groupDepartmentRosters,
  buildDepartmentWorkbook,
  buildDepartmentExamRosterArchive,
} = require('../services/learningAnalytics/learningAnalyticsDepartmentRosterExportService');

const students = [
  {
    studentId: 'b2',
    college: '文學院',
    department: '外文系',
    cohort: '113',
    hasValidExam: true,
    isB2plus: true,
    bestCefr: 'B2',
    lastExamDate: '2026-03-01',
  },
  {
    studentId: 'below',
    college: '文學院',
    department: '外文系',
    cohort: '114',
    hasValidExam: 1,
    isB2plus: 0,
    bestCefr: 'B1',
    lastExamDate: '2026-01-15',
  },
  {
    studentId: 'none',
    college: '文學院',
    department: '外文系',
    cohort: '114',
    hasValidExam: false,
    isB2plus: false,
  },
  {
    studentId: 'flagged',
    college: '文學院',
    department: '外文系',
    cohort: '112',
    hasValidExam: 0,
    isB2plus: 1,
    bestCefr: 'B2',
  },
  {
    studentId: 'ee',
    college: '工學院',
    department: '電機系',
    cohort: '113',
    hasValidExam: true,
    isB2plus: false,
    bestCefr: 'A2',
    lastExamDate: '2025-12-01',
  },
];

const exams = [
  { studentId: 'b2', skill: 'listening', rawScore: 40, cefrLevel: 'A2', instrument: 'IELTS', examDate: '2024-01-01', status: 'valid' },
  { studentId: 'b2', skill: 'listening', rawScore: 80, cefrLevel: 'B2', instrument: 'BESTEP', examDate: '2026-02-01', status: 'valid' },
  { studentId: 'b2', skill: 'reading', rawScore: 70, cefrLevel: 'B1', instrument: 'TOEIC', examDate: '2026-01-20', status: 'valid' },
  { studentId: 'b2', skill: 'speaking', rawScore: 90, cefrLevel: 'C1', instrument: 'BESTEP', examDate: '2025-11-03', status: 'valid' },
  { studentId: 'below', skill: 'writing', rawScore: 88, cefrLevel: 'B2', instrument: 'GEPT', examDate: '2026-01-15', status: 'valid' },
  { studentId: 'none', skill: 'listening', rawScore: 99, cefrLevel: 'C2', instrument: 'GSAT', examDate: '2025-01-01', status: 'valid' },
  { studentId: 'ee', skill: 'listening', rawScore: 10, cefrLevel: 'A1', excludeFlag: true, status: 'valid' },
];

function countTable(sheet) {
  let headerRow = 0;
  for (let row = 1; row <= sheet.rowCount; row += 1) {
    const values = [1, 2, 3].map((column) => sheet.getRow(row).getCell(column).value);
    if (values[0] === '項目' && values[1] === '人數' && values[2] === '百分比') {
      headerRow = row;
      break;
    }
  }
  const rows = [];
  for (let row = headerRow + 1; headerRow && row <= sheet.rowCount; row += 1) {
    const item = sheet.getRow(row).getCell(1).value;
    if (!item) break;
    rows.push({
      item,
      count: sheet.getRow(row).getCell(2).value,
      percent: sheet.getRow(row).getCell(3).value,
    });
  }
  return rows;
}

function columnValues(sheet, header) {
  const headers = sheet.getRow(1).values.slice(1);
  const index = headers.indexOf(header);
  const values = [];
  for (let row = 2; row <= sheet.rowCount; row += 1) {
    values.push(sheet.getRow(row).getCell(index + 1).value || '');
  }
  return values;
}

describe('department exam roster export', () => {
  it('splits each department into no exam, below B2, and B2 or above', () => {
    expect(classifyExamStatus({ hasValidExam: false, isB2plus: true })).toBe('no_exam');
    expect(classifyExamStatus({ hasValidExam: 1, isB2plus: 0 })).toBe('below_b2');
    expect(classifyExamStatus({ hasValidExam: '1', isB2plus: '1' })).toBe('b2_plus');

    const names = new Map([['B2', '林同學'], ['NONE', '陳同學']]);
    const grades = new Map([['NONE', '2'], ['EE', '大三']]);
    const groups = groupDepartmentRosters(students, { names, grades, exams });

    expect(groups.map((group) => group.department)).toEqual(['外文系', '電機系']);
    const foreign = groups[0];
    expect(foreign.noExam.map((row) => row.studentId)).toEqual(['flagged', 'none']);
    expect(foreign.noExam.find((row) => row.studentId === 'none')).toEqual(expect.objectContaining({
      studentName: '陳同學',
      grade: '大二',
      bestCefr: '',
      lastExamDate: '',
    }));
    expect(foreign.noExam.find((row) => row.studentId === 'flagged').bestCefr).toBe('');
    expect(foreign.belowB2).toEqual([expect.objectContaining({
      studentId: 'below',
      寫作英檢類別: '全民英檢 GEPT',
      寫作考試時間: '2026-01-15',
      寫作原始分數: 88,
      寫作CEFR: 'B2',
      閱讀英檢類別: '',
    })]);
    expect(foreign.b2Plus).toEqual([expect.objectContaining({
      studentId: 'b2',
      studentName: '林同學',
      bestCefr: 'B2',
      lastExamDate: '2026-03-01',
      閱讀英檢類別: 'TOEIC L&R',
      閱讀考試時間: '2026-01-20',
      閱讀原始分數: 70,
      閱讀CEFR: 'B1',
      聽力英檢類別: 'BESTEP',
      聽力考試時間: '2026-02-01',
      聽力原始分數: 80,
      聽力CEFR: 'B2',
      口說英檢類別: 'BESTEP',
      口說考試時間: '2025-11-03',
      口說原始分數: 90,
      口說CEFR: 'C1',
      寫作原始分數: '',
      寫作CEFR: '',
    })]);
    expect(foreign.skillB2).toEqual({
      listening: 1,
      reading: 0,
      speaking: 1,
      writing: 1,
    });
    expect(foreign.flaggedB2WithoutExam).toBe(1);
    expect(foreign.noExam.length + foreign.belowB2.length + foreign.b2Plus.length).toBe(4);
    expect(groups[1].belowB2[0]).toEqual(expect.objectContaining({
      studentId: 'ee',
      grade: '大三',
      bestCefr: 'A2',
    }));
  });

  it('packs one workbook per department and keeps the three roster sheets', async () => {
    const archived = await buildDepartmentExamRosterArchive({
      students,
      names: new Map([['B2', '林同學']]),
      grades: new Map(),
      exams,
      snapshotVersion: 'synth/1',
      gradeSemester: '114-2',
      filters: { college: '文學院' },
    });

    expect(archived.fileName).toMatch(/^EEARS_LA_dept_exam_roster_synth_1_\d{8}_\d{4}\.zip$/);
    expect(archived.departmentCount).toBe(2);
    expect(archived.rowCount).toBe(5);
    expect(archived.fileNames).toEqual(['外文系.xlsx', '電機系.xlsx']);
    expect(archived.buffer.includes(Buffer.from('外文系.xlsx'))).toBe(true);
    expect(archived.buffer.includes(Buffer.from('電機系.xlsx'))).toBe(true);

    const groups = groupDepartmentRosters(students, {
      names: new Map([['B2', '林同學']]),
      grades: new Map(),
      exams,
    });
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await buildDepartmentWorkbook(groups[0], {
      snapshotVersion: 'synth/1',
      gradeSemester: '114-2',
      college: '文學院',
    }).xlsx.writeBuffer());
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([
      '說明',
      '沒有英檢成績',
      '有成績未達B2',
      '有成績B2以上',
    ]);
    expect(columnValues(workbook.getWorksheet('沒有英檢成績'), '學號')).toEqual(['flagged', 'none']);
    expect(workbook.getWorksheet('沒有英檢成績').getRow(1).values).not.toContain('閱讀英檢類別');
    expect(columnValues(workbook.getWorksheet('有成績未達B2'), '目前最佳 CEFR')).toEqual(['B1']);
    expect(columnValues(workbook.getWorksheet('有成績未達B2'), '寫作英檢類別')).toEqual(['全民英檢 GEPT']);
    expect(columnValues(workbook.getWorksheet('有成績未達B2'), '寫作考試時間')).toEqual(['2026-01-15']);
    const belowHeaders = workbook.getWorksheet('有成績未達B2').getRow(1).values.slice(1);
    expect(belowHeaders.indexOf('閱讀英檢類別')).toBeLessThan(belowHeaders.indexOf('聽力英檢類別'));
    expect(belowHeaders.indexOf('聽力英檢類別')).toBeLessThan(belowHeaders.indexOf('口說英檢類別'));
    expect(belowHeaders.indexOf('口說英檢類別')).toBeLessThan(belowHeaders.indexOf('寫作英檢類別'));
    expect(belowHeaders.indexOf('閱讀英檢類別') + 1).toBe(belowHeaders.indexOf('閱讀考試時間'));
    expect(belowHeaders.indexOf('閱讀考試時間') + 1).toBe(belowHeaders.indexOf('閱讀原始分數'));
    expect(belowHeaders.indexOf('閱讀原始分數') + 1).toBe(belowHeaders.indexOf('閱讀CEFR'));
    expect(columnValues(workbook.getWorksheet('有成績B2以上'), '學號')).toEqual(['b2']);
    expect(columnValues(workbook.getWorksheet('有成績B2以上'), '聽力原始分數')).toEqual([80]);
    expect(columnValues(workbook.getWorksheet('有成績B2以上'), '聽力CEFR')).toEqual(['B2']);
    expect(columnValues(workbook.getWorksheet('有成績B2以上'), '聽力英檢類別')).toEqual(['BESTEP']);
    expect(columnValues(workbook.getWorksheet('有成績B2以上'), '寫作CEFR')).toEqual(['']);
    const notes = columnValues(workbook.getWorksheet('說明'), '內容');
    expect(notes).toEqual(expect.arrayContaining(['外文系', 'synth/1', '文學院']));
    expect(countTable(workbook.getWorksheet('說明'))).toEqual([
      { item: '學生數', count: 4, percent: '100%' },
      { item: '沒有英檢成績', count: 2, percent: '50%' },
      { item: '有成績未達 B2', count: 1, percent: '25%' },
      { item: '有成績且 B2 以上', count: 1, percent: '25%' },
      { item: '聽力達 B2 以上', count: 1, percent: '25%' },
      { item: '聽力未達 B2', count: 3, percent: '75%' },
      { item: '閱讀達 B2 以上', count: 0, percent: '0%' },
      { item: '閱讀未達 B2', count: 4, percent: '100%' },
      { item: '口說達 B2 以上', count: 1, percent: '25%' },
      { item: '口說未達 B2', count: 3, percent: '75%' },
      { item: '寫作達 B2 以上', count: 1, percent: '25%' },
      { item: '寫作未達 B2', count: 3, percent: '75%' },
    ]);
  });

  it('refuses an empty roster', async () => {
    await expect(buildDepartmentExamRosterArchive({ students: [] })).rejects.toMatchObject({
      status: 400,
      code: 'EMPTY_DEPARTMENT_ROSTER',
    });
  });
});
