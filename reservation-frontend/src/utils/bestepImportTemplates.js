import * as XLSX from 'xlsx';

const PART_SPECS = [
  ['listening', '聽力', [40, 40, 60]],
  ['reading', '閱讀', [20, 60, 60]],
  ['speaking', '口說', [80, 130, 150]],
  ['writing', '寫作', [80, 130, 150]],
];
const PART_NUMERALS = ['一', '二', '三'];

function percent(score, max) {
  return Math.round((score / max) * 10) / 10;
}

function skillCells(level, parts, marks) {
  const total = parts.reduce((sum, value) => sum + value, 0);
  const full = marks.reduce((sum, value) => sum + value, 0);
  const cells = [total, level, percent(total, full)];
  parts.forEach((score, index) => {
    cells.push(score, percent(score, marks[index]));
  });
  return { total, cells };
}

/**
 * 培力英檢成績匯入範例列。表頭對齊 bestepImportService FIELD_MAPPINGS.scores。
 */
export function buildBestepScoreTemplateSheets() {
  const header = ['學號', '姓名'];
  PART_SPECS.forEach(([, label]) => {
    header.push(`${label}分數`, `${label}等級`, `${label}達成率`);
    PART_NUMERALS.forEach((numeral) => {
      header.push(`${label}第${numeral}部分分數`, `${label}第${numeral}部分達成率`);
    });
  });
  header.push('總分');

  const examples = [
    {
      studentId: 'B123456789',
      name: '王小明',
      levels: ['B2+', 'B2', 'B2', 'C1'],
      parts: [[38, 36, 54], [18, 48, 46], [65, 105, 110], [72, 118, 130]],
    },
    {
      studentId: 'B123456790',
      name: '陳小華',
      levels: ['B1+', 'B1', 'A2', 'B2'],
      parts: [[30, 28, 37], [14, 40, 34], [0, 0, 0], [60, 90, 100]],
    },
    {
      studentId: 'B123456791',
      name: '李大文',
      levels: ['B2', 'B2', 'B2', 'B2'],
      parts: [[36, 34, 50], [17, 50, 48], [70, 110, 120], [70, 115, 125]],
    },
  ];

  const rows = examples.map((example) => {
    const cells = [example.studentId, example.name];
    let grandTotal = 0;
    example.parts.forEach((parts, index) => {
      const skill = skillCells(example.levels[index], parts, PART_SPECS[index][2]);
      grandTotal += skill.total;
      cells.push(...skill.cells);
    });
    cells.push(grandTotal);
    return cells;
  });

  const guideRows = [
    ['填寫說明'],
    ['1) 學期於匯入頁面選擇，不要寫在 Excel'],
    ['2) 115-1 起（含）僅「報名成功」的學號會寫入。115-1 之前沒有系統報名也可以匯入，有成績即視為報名成功'],
    ['3) 分數範圍：聽力/閱讀 0–140；口說/寫作 0–360（0 分為有效分數）'],
    ['4) CEFR 等級可為 A1、A1+、A2、A2+、B1、B1+、B2、B2+、C1、C1+、C2、C2+。加號會保留，B2+ 不會變成 B2 或 C1。未達 A1 會記成 A1'],
    ['5) 各科可附達成率與三部分分數、達成率。聽力滿分 40、40、60；閱讀 20、60、60；口說與寫作各 80、130、150'],
    ['6) 三部分分數都填時，總和須與該科分數相差不超過 1。部分達成率為 0–100，可省略'],
    ['7) 沒有三部分欄位的舊格式仍可匯入，但分析頁的「部分細項」不會有各部分弱項'],
    ['8) 總分可省略；四科分數齊全時系統自動加總。若填寫總分，須與四科加總相差不超過 1 分'],
    ['9) 系統會自動計算整體等級（取最低項）與達標狀態（四科皆達 B2 以上，B2+ 算達標）'],
    [''],
    ['官方成績單表頭亦支援（擇一即可）：'],
    ['  考生姓名、聽力總分、聽力CEFR級數、聽力達成率、聽力第一部分分數、聽力第一部分達成率'],
    ['  閱讀、口說、寫作同樣可用「總分」「CEFR級數」與「第幾部分分數／達成率」；「部份」與「部分」皆可'],
  ];

  return { header, rows, guideRows };
}

function downloadWorkbook(workbook, filename) {
  XLSX.writeFile(workbook, filename);
}

/**
 * 培力英檢成績匯入範例（表頭與 bestepImportService FIELD_MAPPINGS.scores 對齊）
 */
export function downloadBestepScoreTemplate() {
  const { header, rows, guideRows } = buildBestepScoreTemplateSheets();
  const wb = XLSX.utils.book_new();
  const sheetData = XLSX.utils.aoa_to_sheet([header, ...rows]);
  XLSX.utils.book_append_sheet(wb, sheetData, '成績範例');
  const guide = XLSX.utils.aoa_to_sheet(guideRows);
  XLSX.utils.book_append_sheet(wb, guide, '填寫說明');
  downloadWorkbook(wb, '培力英檢成績匯入範例.xlsx');
}

/**
 * 培力英檢出席匯入範例（表頭與 bestepImportService FIELD_MAPPINGS.attendance 對齊）
 */
export function downloadBestepAttendanceTemplate() {
  const wb = XLSX.utils.book_new();
  const header = [[
    '學號',
    '姓名',
    '報考項目',
    'L出缺席',
    'R出缺席',
    'S出缺席',
    'W出缺席',
    '缺席原因',
  ]];
  const rows = [
    ['B123456789', '王小明', 'LR', '出席', '出席', '', '', ''],
    ['B123456790', '陳小華', 'LR', '缺席', '出席', '', '', '遲到'],
    ['B123456791', '李大文', 'SW', '', '', '出席', '缺席', ''],
    ['B123456792', '林小美', 'LR,S,W', '出席', '出席', '出席', '缺席', ''],
  ];
  const sheetData = XLSX.utils.aoa_to_sheet([...header, ...rows]);
  XLSX.utils.book_append_sheet(wb, sheetData, '出席範例');

  const guideRows = [
    ['填寫說明'],
    ['1) 學期、考試日期於匯入頁面選擇，不要寫在 Excel'],
    ['2) 建議使用官方出缺席表格式（本範例工作表）'],
    ['3) 報考項目範例：LR、SW、L、R、S、W、LR,S,W（多項以逗號分隔）'],
    ['4) L/R/S/W 出缺席欄位填「出席」或「缺席」；未報考該項可留空（視為出席）'],
    ['5) 僅「報名成功」的學號會寫入'],
    ['6) 若 Excel 含報考項目，匯入頁的考試類型僅作輔助；以每列報考項目為準'],
    [''],
    ['簡易格式亦支援（每場 LR 或 SW 分別匯入時可用）：'],
    ['  學號、姓名、出席狀態（出席、缺席、是、否）'],
  ];
  const guide = XLSX.utils.aoa_to_sheet(guideRows);
  XLSX.utils.book_append_sheet(wb, guide, '填寫說明');

  downloadWorkbook(wb, '培力英檢出席匯入範例.xlsx');
}
