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
  { studentId: 'b2', skill: 'listening', rawScore: 40, cefrLevel: 'A2', status: 'valid' },
  { studentId: 'b2', skill: 'listening', rawScore: 80, cefrLevel: 'B2', status: 'valid' },
  { studentId: 'b2', skill: 'reading', rawScore: 70, cefrLevel: 'B1', status: 'valid' },
  { studentId: 'b2', skill: 'speaking', rawScore: 90, cefrLevel: 'C1', status: 'valid' },
  { studentId: 'below', skill: 'writing', rawScore: 88, cefrLevel: 'B2', status: 'valid' },
  { studentId: 'none', skill: 'listening', rawScore: 99, cefrLevel: 'C2', instrument: 'GSAT', status: 'valid' },
  { studentId: 'ee', skill: 'listening', rawScore: 10, cefrLevel: 'A1', excludeFlag: true, status: 'valid' },
];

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
    expect(foreign.belowB2.map((row) => row.studentId)).toEqual(['below']);
    expect(foreign.b2Plus).toEqual([expect.objectContaining({
      studentId: 'b2',
      studentName: '林同學',
      bestCefr: 'B2',
      lastExamDate: '2026-03-01',
      聽力原始分: 80,
      '聽力 CEFR': 'B2',
      閱讀原始分: 70,
      '閱讀 CEFR': 'B1',
      口說原始分: 90,
      '口說 CEFR': 'C1',
      寫作原始分: '',
      '寫作 CEFR': '',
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
    expect(columnValues(workbook.getWorksheet('有成績未達B2'), '目前最佳 CEFR')).toEqual(['B1']);
    expect(columnValues(workbook.getWorksheet('有成績B2以上'), '學號')).toEqual(['b2']);
    expect(columnValues(workbook.getWorksheet('有成績B2以上'), '聽力原始分')).toEqual([80]);
    expect(columnValues(workbook.getWorksheet('有成績B2以上'), '聽力 CEFR')).toEqual(['B2']);
    expect(columnValues(workbook.getWorksheet('有成績B2以上'), '寫作 CEFR')).toEqual(['']);
    expect(workbook.getWorksheet('有成績未達B2').getRow(1).values).not.toContain('聽力原始分');
    const notes = columnValues(workbook.getWorksheet('說明'), '內容');
    const noteKeys = columnValues(workbook.getWorksheet('說明'), '項目');
    expect(noteKeys).toEqual(expect.arrayContaining([
      '聽力達 B2 以上',
      '聽力未達 B2',
      '閱讀達 B2 以上',
      '閱讀未達 B2',
      '口說達 B2 以上',
      '口說未達 B2',
      '寫作達 B2 以上',
      '寫作未達 B2',
    ]));
    expect(notes).toEqual(expect.arrayContaining([
      '外文系',
      'synth/1',
      '文學院',
      4,
      2,
      1,
      1,
      '1 人，25%',
      '3 人，75%',
      '0 人，0%',
      '4 人，100%',
    ]));
  });

  it('refuses an empty roster', async () => {
    await expect(buildDepartmentExamRosterArchive({ students: [] })).rejects.toMatchObject({
      status: 400,
      code: 'EMPTY_DEPARTMENT_ROSTER',
    });
  });
});
