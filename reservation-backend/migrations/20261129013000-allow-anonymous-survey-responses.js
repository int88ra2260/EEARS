'use strict';

/**
 * 匿名問卷沒有學號。survey_responses.studentId 若是 NOT NULL，
 * 或 uniq_student_survey_semester 把空學號看成同一筆，送出就會失敗。
 * 具名填答仍以 generated key 保持同一學生、同一問卷、同一學期只有一筆。
 */
module.exports = {
  async up(queryInterface) {
    const dialect = queryInterface.sequelize.getDialect();
    if (dialect !== 'mysql' && dialect !== 'mariadb') return;

    const table = 'survey_responses';
    const desc = await queryInterface.describeTable(table).catch(() => null);
    if (!desc) return;

    const nullable = [
      ['studentId', 'VARCHAR(80)'],
      ['studentName', 'VARCHAR(120)'],
      ['studentEmail', 'VARCHAR(200)'],
      ['eventType', 'VARCHAR(120)'],
      ['activityType', 'VARCHAR(120)'],
    ];
    const pending = nullable.filter(([name]) => desc[name] && desc[name].allowNull === false);
    if (pending.length) {
      const clauses = pending.map(([name, sqlType]) => `MODIFY \`${name}\` ${sqlType} NULL`).join(', ');
      await queryInterface.sequelize.query(`ALTER TABLE \`${table}\` ${clauses}`);
    }

    const after = await queryInterface.describeTable(table);
    if (after.studentId && after.surveyId && after.semester && !after.namedStudentSurveyKey) {
      await queryInterface.sequelize.query(
        `ALTER TABLE \`${table}\`
         ADD COLUMN namedStudentSurveyKey VARCHAR(220)
         GENERATED ALWAYS AS (
           IF(studentId IS NULL OR studentId = '',
              NULL,
              CONCAT(studentId, '#', surveyId, '#', semester))
         ) STORED`
      );
    }

    const [indexes] = await queryInterface.sequelize.query(`SHOW INDEX FROM \`${table}\``);
    const byName = new Map();
    for (const row of indexes || []) {
      const name = row.Key_name;
      if (!byName.has(name)) byName.set(name, []);
      byName.get(name).push(row);
    }

    const namedKey = byName.get('uniq_named_student_survey_semester') || [];
    if (!namedKey.length && (await queryInterface.describeTable(table)).namedStudentSurveyKey) {
      await queryInterface.addIndex(table, ['namedStudentSurveyKey'], {
        unique: true,
        name: 'uniq_named_student_survey_semester',
      });
    }

    for (const [name, parts] of byName.entries()) {
      const columns = parts
        .slice()
        .sort((a, b) => Number(a.Seq_in_index) - Number(b.Seq_in_index))
        .map((part) => part.Column_name);
      const unique = parts.every((part) => Number(part.Non_unique) === 0);
      const isLegacyAnonymousKey = unique && (
        columns.join(',') === 'studentId,surveyId,semester'
        || columns.join(',') === 'studentId,semester'
      );
      if (isLegacyAnonymousKey) {
        await queryInterface.removeIndex(table, name).catch(() => {});
      }
    }
  },

  async down(queryInterface) {
    const dialect = queryInterface.sequelize.getDialect();
    if (dialect !== 'mysql' && dialect !== 'mariadb') return;

    const table = 'survey_responses';
    const desc = await queryInterface.describeTable(table).catch(() => null);
    if (!desc) return;

    await queryInterface.removeIndex(table, 'uniq_named_student_survey_semester').catch(() => {});
    if (desc.namedStudentSurveyKey) {
      await queryInterface.removeColumn(table, 'namedStudentSurveyKey').catch(() => {});
    }

    const [indexes] = await queryInterface.sequelize.query(`SHOW INDEX FROM \`${table}\``);
    const hasComposite = (indexes || []).some((row) => row.Key_name === 'uniq_student_survey_semester');
    if (!hasComposite && desc.studentId && desc.surveyId && desc.semester) {
      await queryInterface.addConstraint(table, {
        fields: ['studentId', 'surveyId', 'semester'],
        type: 'unique',
        name: 'uniq_student_survey_semester',
      }).catch(() => {});
    }
  },
};
