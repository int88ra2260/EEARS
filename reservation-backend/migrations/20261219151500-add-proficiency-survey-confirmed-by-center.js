'use strict';

/** 記下確認是中心先做的，系所承辦人畫面才能顯示對應提示。 */

module.exports = {
  async up(queryInterface, Sequelize) {
    const table = await queryInterface.describeTable('proficiency_survey_members').catch(() => null);
    if (!table) return;
    if (!table.confirmedByCenter) {
      await queryInterface.addColumn('proficiency_survey_members', 'confirmedByCenter', {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }

    const [departments] = await queryInterface.sequelize.query(
      'SELECT reviewerUsername FROM proficiency_survey_departments',
    );
    const reviewers = new Set(
      (departments || [])
        .map((row) => String(row.reviewerUsername || '').trim().toUpperCase())
        .filter(Boolean),
    );
    const [audits] = await queryInterface.sequelize.query(`
      SELECT a.surveyId, a.studentId, a.actor
      FROM proficiency_survey_audits a
      INNER JOIN (
        SELECT surveyId, studentId, MAX(id) AS maxId
        FROM proficiency_survey_audits
        WHERE action IN ('dept_confirm', 'confirm_none')
        GROUP BY surveyId, studentId
      ) latest ON latest.maxId = a.id
    `);
    for (const row of audits || []) {
      const actor = String(row.actor || '').trim().toUpperCase();
      if (!actor || reviewers.has(actor)) continue;
      await queryInterface.sequelize.query(
        `UPDATE proficiency_survey_members
         SET confirmedByCenter = 1
         WHERE surveyId = :surveyId
           AND studentId = :studentId
           AND status IN ('dept_confirmed', 'confirmed_score', 'confirmed_none', 'ingest_failed')`,
        { replacements: { surveyId: row.surveyId, studentId: row.studentId } },
      );
    }
  },

  async down(queryInterface) {
    const table = await queryInterface.describeTable('proficiency_survey_members').catch(() => null);
    if (!table || !table.confirmedByCenter) return;
    await queryInterface.removeColumn('proficiency_survey_members', 'confirmedByCenter');
  },
};
