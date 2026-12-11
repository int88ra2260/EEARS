'use strict';

/** 系所登入改綁員工編號；生物醫學與護理改用計畫書代碼。 */

module.exports = {
  async up(queryInterface, Sequelize) {
    const table = await queryInterface.describeTable('proficiency_survey_departments');
    if (!table.reviewerUsername) {
      await queryInterface.addColumn('proficiency_survey_departments', 'reviewerUsername', {
        type: Sequelize.STRING(50),
        allowNull: false,
        defaultValue: '',
      });
    }
    await queryInterface.sequelize.query(
      "UPDATE proficiency_survey_departments SET code = 'B806', codePending = 0 WHERE code = 'TBD-BIOMED'",
    );
    await queryInterface.sequelize.query(
      "UPDATE proficiency_survey_departments SET code = 'B807', codePending = 0 WHERE code = 'TBD-NURSING'",
    );
    await queryInterface.sequelize.query(
      "UPDATE proficiency_survey_members SET departmentCode = 'B806' WHERE departmentCode = 'TBD-BIOMED'",
    );
    await queryInterface.sequelize.query(
      "UPDATE proficiency_survey_members SET departmentCode = 'B807' WHERE departmentCode = 'TBD-NURSING'",
    );
  },

  async down(queryInterface) {
    const table = await queryInterface.describeTable('proficiency_survey_departments');
    if (table.reviewerUsername) {
      await queryInterface.removeColumn('proficiency_survey_departments', 'reviewerUsername');
    }
  },
};
