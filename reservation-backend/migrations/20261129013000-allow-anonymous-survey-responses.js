'use strict';

/**
 * 匿名問卷的學號必須可以是 NULL。
 * 先前用 generated column 改唯一鍵時，MySQL 會重建 survey_responses，
 * 重建過程把既有外鍵加回去就失敗（Cannot add foreign key constraint）。
 * 這裡只放寬學號／姓名／信箱，不新增欄位、不重建唯一鍵。
 * InnoDB 的 UNIQUE 允許多筆 NULL，所以匿名回覆不會被擋成同一筆。
 */
const NULLABLE_COLUMNS = ['studentId', 'studentName', 'studentEmail'];
const FK_RULES = new Set(['CASCADE', 'RESTRICT', 'SET NULL', 'NO ACTION', 'SET DEFAULT']);

function assertIdent(value) {
  const text = String(value || '');
  if (!/^[A-Za-z0-9_]+$/.test(text)) {
    throw new Error(`無法使用的識別名稱 ${text}`);
  }
  return text;
}

function assertRule(rule) {
  const value = String(rule || '').toUpperCase();
  if (!FK_RULES.has(value)) throw new Error(`不認識的外鍵動作 ${rule}`);
  return value;
}

function groupForeignKeys(rows, tableField) {
  const grouped = new Map();
  for (const row of rows || []) {
    const key = `${row.tableName}.${row.constraintName}`;
    if (!grouped.has(key)) {
      grouped.set(key, {
        tableName: assertIdent(row.tableName || tableField),
        name: assertIdent(row.constraintName),
        columns: [],
        refTable: assertIdent(row.referencedTable),
        refColumns: [],
        updateRule: assertRule(row.updateRule),
        deleteRule: assertRule(row.deleteRule),
      });
    }
    const fk = grouped.get(key);
    fk.columns.push(assertIdent(row.columnName));
    fk.refColumns.push(assertIdent(row.referencedColumn));
  }
  return [...grouped.values()];
}

async function listForeignKeys(sequelize, table) {
  const [outgoing] = await sequelize.query(
    `SELECT k.TABLE_NAME AS tableName, k.CONSTRAINT_NAME AS constraintName,
            k.COLUMN_NAME AS columnName, k.REFERENCED_TABLE_NAME AS referencedTable,
            k.REFERENCED_COLUMN_NAME AS referencedColumn,
            r.UPDATE_RULE AS updateRule, r.DELETE_RULE AS deleteRule
     FROM information_schema.KEY_COLUMN_USAGE k
     INNER JOIN information_schema.REFERENTIAL_CONSTRAINTS r
       ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA
      AND r.TABLE_NAME = k.TABLE_NAME
      AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
     WHERE k.TABLE_SCHEMA = DATABASE()
       AND k.TABLE_NAME = ?
       AND k.REFERENCED_TABLE_NAME IS NOT NULL
     ORDER BY k.CONSTRAINT_NAME, k.ORDINAL_POSITION`,
    { replacements: [table] }
  );
  const [incoming] = await sequelize.query(
    `SELECT k.TABLE_NAME AS tableName, k.CONSTRAINT_NAME AS constraintName,
            k.COLUMN_NAME AS columnName, k.REFERENCED_TABLE_NAME AS referencedTable,
            k.REFERENCED_COLUMN_NAME AS referencedColumn,
            r.UPDATE_RULE AS updateRule, r.DELETE_RULE AS deleteRule
     FROM information_schema.KEY_COLUMN_USAGE k
     INNER JOIN information_schema.REFERENTIAL_CONSTRAINTS r
       ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA
      AND r.TABLE_NAME = k.TABLE_NAME
      AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
     WHERE k.CONSTRAINT_SCHEMA = DATABASE()
       AND k.REFERENCED_TABLE_NAME = ?
     ORDER BY k.TABLE_NAME, k.CONSTRAINT_NAME, k.ORDINAL_POSITION`,
    { replacements: [table] }
  );
  return groupForeignKeys([...(outgoing || []), ...(incoming || [])], table);
}

async function dropForeignKeys(sequelize, foreignKeys) {
  for (const fk of foreignKeys) {
    await sequelize.query(`ALTER TABLE \`${fk.tableName}\` DROP FOREIGN KEY \`${fk.name}\``);
  }
}

async function restoreForeignKeys(sequelize, foreignKeys) {
  for (const fk of foreignKeys) {
    const cols = fk.columns.map((column) => `\`${column}\``).join(', ');
    const refs = fk.refColumns.map((column) => `\`${column}\``).join(', ');
    await sequelize.query(
      `ALTER TABLE \`${fk.tableName}\` ADD CONSTRAINT \`${fk.name}\` FOREIGN KEY (${cols}) REFERENCES \`${fk.refTable}\` (${refs}) ON UPDATE ${fk.updateRule} ON DELETE ${fk.deleteRule}`
    );
  }
}

function isForeignKeyRebuildError(err) {
  const parent = err && err.parent;
  const message = `${err && err.message ? err.message : ''} ${parent && parent.message ? parent.message : ''}`;
  return /foreign key/i.test(message) || (parent && (parent.errno === 1215 || parent.code === 'ER_CANNOT_ADD_FOREIGN'));
}

async function columnInfo(sequelize, table, column) {
  const [rows] = await sequelize.query(
    `SELECT COLUMN_TYPE AS columnType, IS_NULLABLE AS isNullable,
            CHARACTER_SET_NAME AS charsetName, COLLATION_NAME AS collationName
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    { replacements: [table, column] }
  );
  return rows[0] || null;
}

async function makeNullable(sequelize, table, column) {
  const col = await columnInfo(sequelize, table, column);
  if (!col || col.isNullable === 'YES') return;
  const columnType = String(col.columnType || '');
  if (!/^[a-z0-9(), ]+$/i.test(columnType)) {
    throw new Error(`無法沿用 ${column} 的欄位型別`);
  }
  let charset = '';
  if (col.charsetName) {
    charset = ` CHARACTER SET ${assertIdent(col.charsetName)} COLLATE ${assertIdent(col.collationName)}`;
  }
  await sequelize.query(
    `ALTER TABLE \`${table}\` MODIFY \`${assertIdent(column)}\` ${columnType}${charset} NULL`
  );
}

module.exports = {
  async up(queryInterface) {
    const dialect = queryInterface.sequelize.getDialect();
    if (dialect !== 'mysql' && dialect !== 'mariadb') return;

    const sequelize = queryInterface.sequelize;
    const table = 'survey_responses';
    const desc = await queryInterface.describeTable(table).catch(() => null);
    if (!desc) return;

    const pending = [];
    for (const column of NULLABLE_COLUMNS) {
      if (!desc[column]) continue;
      const info = await columnInfo(sequelize, table, column);
      if (info && info.isNullable !== 'YES') pending.push(column);
    }
    const dropGenerated = Boolean(desc.namedStudentSurveyKey);
    if (!pending.length && !dropGenerated) return;

    const apply = async () => {
      const current = await queryInterface.describeTable(table).catch(() => ({}));
      if (current.namedStudentSurveyKey) {
        await sequelize.query(`ALTER TABLE \`${table}\` DROP COLUMN \`namedStudentSurveyKey\``);
      }
      for (const column of pending) {
        await makeNullable(sequelize, table, column);
      }
    };

    try {
      await apply();
    } catch (err) {
      if (!isForeignKeyRebuildError(err)) throw err;
      const foreignKeys = await listForeignKeys(sequelize, table);
      await dropForeignKeys(sequelize, foreignKeys);
      try {
        await apply();
      } finally {
        await restoreForeignKeys(sequelize, foreignKeys);
      }
    }
  },

  async down() {
    // 匿名回覆的學號已是 NULL，不能再改回 NOT NULL。
  },
};
