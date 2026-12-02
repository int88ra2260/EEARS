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
    const groups = groupDepartmentRosters(students, { names, grades });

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
    })]);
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

    const groups = groupDepartmentRosters(students, { names: new Map([['B2', '林同學']]), grades: new Map() });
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
    const notes = columnValues(workbook.getWorksheet('說明'), '內容');
    expect(notes).toEqual(expect.arrayContaining(['外文系', 'synth/1', '文學院', 4, 2, 1, 1]));
  });

  it('refuses an empty roster', async () => {
    await expect(buildDepartmentExamRosterArchive({ students: [] })).rejects.toMatchObject({
      status: 400,
      code: 'EMPTY_DEPARTMENT_ROSTER',
    });
  });
});
