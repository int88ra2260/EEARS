'use strict';

/** 系所確認與中心入庫分開。系所確認後狀態是 dept_confirmed，尚未寫入英檢成績。 */

function parseEnumValues(typeText) {
  const matched = String(typeText || '').match(/^enum\((.+)\)$/i);
  if (!matched) return null;
  const values = [];
  const re = /'([^']*)'/g;
  let hit = re.exec(matched[1]);
  while (hit) {
    values.push(String(hit[1] || ''));
    hit = re.exec(matched[1]);
  }
  return values;
}

function toSqlEnum(values) {
  return values.map((value) => `'${String(value).replace(/'/g, "''")}'`).join(', ');
}

module.exports = {
  async up(queryInterface) {
    const tableName = 'proficiency_survey_members';
    const columnName = 'status';
    const table = await queryInterface.describeTable(tableName).catch(() => null);
    if (!table || !table[columnName]) return;
    const enumValues = parseEnumValues(table[columnName].type);
    if (!enumValues || enumValues.includes('dept_confirmed')) return;
    const returnedAt = enumValues.indexOf('returned');
    const nextValues = returnedAt >= 0
      ? [...enumValues.slice(0, returnedAt + 1), 'dept_confirmed', ...enumValues.slice(returnedAt + 1)]
      : [...enumValues, 'dept_confirmed'];
    const col = table[columnName];
    const nullSql = col.allowNull ? 'NULL' : 'NOT NULL';
    const defaultSql = col.defaultValue == null
      ? ''
      : ` DEFAULT '${String(col.defaultValue).replace(/'/g, "''")}'`;
    await queryInterface.sequelize.query(
      `ALTER TABLE \`${tableName}\` MODIFY COLUMN \`${columnName}\` ENUM(${toSqlEnum(nextValues)}) ${nullSql}${defaultSql};`,
    );
  },

  async down() {
    // 已寫入 dept_confirmed 的列不能安全縮回舊 enum。
  },
};
