import { buildBestepScoreTemplateSheets } from './bestepImportTemplates';

const PART_MARKS = {
  聽力: [40, 40, 60],
  閱讀: [20, 60, 60],
  口說: [80, 130, 150],
  寫作: [80, 130, 150],
};

function rowObject(header, row) {
  return Object.fromEntries(header.map((key, index) => [key, row[index]]));
}

describe('buildBestepScoreTemplateSheets', () => {
  const { header, rows, guideRows } = buildBestepScoreTemplateSheets();

  it('includes part scores and keeps plus levels', () => {
    expect(header).toEqual(expect.arrayContaining([
      '學號',
      '聽力分數',
      '聽力等級',
      '聽力達成率',
      '聽力第一部分分數',
      '聽力第三部分達成率',
      '寫作第三部分分數',
      '總分',
    ]));
    expect(header).toHaveLength(2 + (4 * 9) + 1);

    const first = rowObject(header, rows[0]);
    const second = rowObject(header, rows[1]);
    expect(first['聽力等級']).toBe('B2+');
    expect(second['聽力等級']).toBe('B1+');
    expect(second['閱讀等級']).toBe('B1');
  });

  it('keeps each skill total equal to its three part scores', () => {
    rows.forEach((row) => {
      const record = rowObject(header, row);
      let grand = 0;
      Object.entries(PART_MARKS).forEach(([label, marks]) => {
        const parts = [1, 2, 3].map((part, index) => {
          const numeral = ['一', '二', '三'][index];
          const score = record[`${label}第${numeral}部分分數`];
          expect(score).toBeGreaterThanOrEqual(0);
          expect(score).toBeLessThanOrEqual(marks[index]);
          return score;
        });
        const total = parts.reduce((sum, value) => sum + value, 0);
        expect(record[`${label}分數`]).toBe(total);
        grand += total;
      });
      expect(record['總分']).toBe(grand);
    });
  });

  it('tells importers that plus levels stay and part columns are optional', () => {
    const guide = guideRows.map((line) => line[0]).join('\n');
    expect(guide).toContain('加號會保留');
    expect(guide).toContain('115-1 之前沒有系統報名也可以匯入');
    expect(guide).not.toContain('正規化為 B2');
    expect(guide).toContain('部分細項');
    expect(guide).toContain('40、40、60');
  });
});
