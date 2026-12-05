'use strict';

/** 培力英檢獎勵與一般英語文測驗獎勵的申請、進度與舊資料。 */

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('english_test_reward_records', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
      rewardType: { type: Sequelize.STRING(32), allowNull: false },
      source: { type: Sequelize.STRING(20), allowNull: false },
      studentId: { type: Sequelize.STRING(20), allowNull: false },
      studentName: { type: Sequelize.STRING(100), allowNull: false },
      academicYear: { type: Sequelize.STRING(8), allowNull: false },
      semester: { type: Sequelize.STRING(2), allowNull: false },
      identityType: { type: Sequelize.STRING(20), allowNull: true },
      departmentGrade: { type: Sequelize.STRING(120), allowNull: true },
      foreignLanguageMajor: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      departmentSubsidy: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      status: { type: Sequelize.STRING(32), allowNull: false },
      amount: { type: Sequelize.INTEGER, allowNull: true },
      suggestedAmount: { type: Sequelize.INTEGER, allowNull: true },
      rewardedSkills: { type: Sequelize.STRING(32), allowNull: true },
      decisionNote: { type: Sequelize.STRING(500), allowNull: true },
      adminNote: { type: Sequelize.STRING(500), allowNull: true },
      testName: { type: Sequelize.STRING(120), allowNull: true },
      testScore: { type: Sequelize.STRING(40), allowNull: true },
      coveredSkills: { type: Sequelize.STRING(32), allowNull: true },
      listeningScore: { type: Sequelize.INTEGER, allowNull: true },
      readingScore: { type: Sequelize.INTEGER, allowNull: true },
      speakingScore: { type: Sequelize.INTEGER, allowNull: true },
      writingScore: { type: Sequelize.INTEGER, allowNull: true },
      listeningCefr: { type: Sequelize.STRING(8), allowNull: true },
      readingCefr: { type: Sequelize.STRING(8), allowNull: true },
      speakingCefr: { type: Sequelize.STRING(8), allowNull: true },
      writingCefr: { type: Sequelize.STRING(8), allowNull: true },
      scoreFileStored: { type: Sequelize.STRING(80), allowNull: true },
      scoreFileOriginal: { type: Sequelize.STRING(255), allowNull: true },
      scoreFileMime: { type: Sequelize.STRING(80), allowNull: true },
      importBatchId: { type: Sequelize.STRING(40), allowNull: true },
      submittedAt: { type: Sequelize.DATE, allowNull: true },
      receivedAt: { type: Sequelize.DATE, allowNull: true },
      reviewedAt: { type: Sequelize.DATE, allowNull: true },
      sentToCashierAt: { type: Sequelize.DATE, allowNull: true },
      reviewedByTeacherId: { type: Sequelize.INTEGER, allowNull: true },
      createdAt: { type: Sequelize.DATE, allowNull: false },
      updatedAt: { type: Sequelize.DATE, allowNull: false },
    });
    await queryInterface.addIndex('english_test_reward_records', ['studentId', 'rewardType', 'status'], {
      name: 'idx_etr_student_type_status',
    });
    await queryInterface.addIndex('english_test_reward_records', ['academicYear', 'semester'], {
      name: 'idx_etr_semester',
    });
    await queryInterface.addIndex('english_test_reward_records', ['importBatchId'], {
      name: 'idx_etr_import_batch',
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('english_test_reward_records');
  },
};
