'use strict';

/** 學生、系所與中心寫入同一筆填報時，用 revision 擋掉過期畫面的寫入。 */

module.exports = {
  async up(queryInterface, Sequelize) {
    const table = await queryInterface.describeTable('proficiency_survey_members').catch(() => null);
    if (!table || table.revision) return;
    await queryInterface.addColumn('proficiency_survey_members', 'revision', {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 0,
    });
  },

  async down(queryInterface) {
    const table = await queryInterface.describeTable('proficiency_survey_members').catch(() => null);
    if (!table || !table.revision) return;
    await queryInterface.removeColumn('proficiency_survey_members', 'revision');
  },
};
