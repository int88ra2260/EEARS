'use strict';

const { DEPARTMENT_SEED } = require('../services/proficiencySurvey/departmentSeed');

/** 英語能力調查：中心建立、學生填報、系所審核，通過後寫入既有英檢。 */

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('proficiency_surveys', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
      semesterId: { type: Sequelize.STRING(12), allowNull: false },
      name: { type: Sequelize.STRING(120), allowNull: false },
      studentStart: { type: Sequelize.DATEONLY, allowNull: false },
      studentEnd: { type: Sequelize.DATEONLY, allowNull: false },
      reviewEnd: { type: Sequelize.DATEONLY, allowNull: false },
      notifyDepartments: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      status: { type: Sequelize.ENUM('draft', 'published', 'closed'), allowNull: false, defaultValue: 'draft' },
      rosterRule: { type: Sequelize.TEXT, allowNull: true },
      rosterGeneratedAt: { type: Sequelize.DATE, allowNull: true },
      publishedAt: { type: Sequelize.DATE, allowNull: true },
      closedAt: { type: Sequelize.DATE, allowNull: true },
      createdBy: { type: Sequelize.STRING(50), allowNull: true },
      createdAt: { type: Sequelize.DATE, allowNull: false },
      updatedAt: { type: Sequelize.DATE, allowNull: false },
    });
    await queryInterface.addIndex('proficiency_surveys', ['semesterId', 'status'], {
      name: 'idx_proficiency_surveys_semester_status',
    });

    await queryInterface.createTable('proficiency_survey_members', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
      surveyId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'proficiency_surveys', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      studentId: { type: Sequelize.STRING(20), allowNull: false },
      studentName: { type: Sequelize.STRING(120), allowNull: false, defaultValue: '' },
      departmentCode: { type: Sequelize.STRING(20), allowNull: true },
      departmentName: { type: Sequelize.STRING(120), allowNull: false, defaultValue: '' },
      college: { type: Sequelize.STRING(120), allowNull: true },
      admissionYear: { type: Sequelize.SMALLINT.UNSIGNED, allowNull: true },
      grade: { type: Sequelize.TINYINT.UNSIGNED, allowNull: true },
      status: {
        type: Sequelize.ENUM(
          'not_submitted',
          'pending_review',
          'returned',
          'confirmed_score',
          'confirmed_none',
          'ingest_failed',
        ),
        allowNull: false,
        defaultValue: 'not_submitted',
      },
      addedManually: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      removedAt: { type: Sequelize.DATE, allowNull: true },
      createdAt: { type: Sequelize.DATE, allowNull: false },
      updatedAt: { type: Sequelize.DATE, allowNull: false },
    });
    await queryInterface.addIndex('proficiency_survey_members', ['surveyId', 'studentId'], {
      unique: true,
      name: 'uk_proficiency_survey_member',
    });
    await queryInterface.addIndex('proficiency_survey_members', ['surveyId', 'status'], {
      name: 'idx_proficiency_survey_member_status',
    });
    await queryInterface.addIndex('proficiency_survey_members', ['surveyId', 'departmentCode'], {
      name: 'idx_proficiency_survey_member_dept',
    });

    await queryInterface.createTable('proficiency_survey_submissions', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
      memberId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'proficiency_survey_members', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      hasScore: { type: Sequelize.BOOLEAN, allowNull: false },
      exams: { type: Sequelize.JSON, allowNull: true },
      declared: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      submittedAt: { type: Sequelize.DATE, allowNull: true },
      reviewNote: { type: Sequelize.STRING(500), allowNull: true },
      returnReason: { type: Sequelize.STRING(500), allowNull: true },
      reviewedAt: { type: Sequelize.DATE, allowNull: true },
      reviewedBy: { type: Sequelize.STRING(50), allowNull: true },
      ingestStatus: {
        type: Sequelize.ENUM('none', 'ingested', 'failed', 'skipped'),
        allowNull: false,
        defaultValue: 'none',
      },
      ingestError: { type: Sequelize.STRING(300), allowNull: true },
      createdAt: { type: Sequelize.DATE, allowNull: false },
      updatedAt: { type: Sequelize.DATE, allowNull: false },
    });
    await queryInterface.addIndex('proficiency_survey_submissions', ['memberId'], {
      name: 'idx_proficiency_survey_submission_member',
    });

    await queryInterface.createTable('proficiency_survey_files', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
      submissionId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'proficiency_survey_submissions', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      storedName: { type: Sequelize.STRING(80), allowNull: false },
      originalName: { type: Sequelize.STRING(255), allowNull: false },
      mime: { type: Sequelize.STRING(80), allowNull: false },
      size: { type: Sequelize.INTEGER.UNSIGNED, allowNull: false },
      createdAt: { type: Sequelize.DATE, allowNull: false },
      updatedAt: { type: Sequelize.DATE, allowNull: false },
    });
    await queryInterface.addIndex('proficiency_survey_files', ['submissionId'], {
      name: 'idx_proficiency_survey_file_submission',
    });

    await queryInterface.createTable('proficiency_survey_departments', {
      code: { type: Sequelize.STRING(20), primaryKey: true, allowNull: false },
      name: { type: Sequelize.STRING(120), allowNull: false },
      contactName: { type: Sequelize.STRING(50), allowNull: false, defaultValue: '' },
      email: { type: Sequelize.STRING(120), allowNull: false, defaultValue: '' },
      codePending: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      createdAt: { type: Sequelize.DATE, allowNull: false },
      updatedAt: { type: Sequelize.DATE, allowNull: false },
    });

    const now = new Date();
    await queryInterface.bulkInsert(
      'proficiency_survey_departments',
      DEPARTMENT_SEED.map((row) => ({ ...row, createdAt: now, updatedAt: now })),
    );

    await queryInterface.createTable('proficiency_survey_audits', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
      surveyId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'proficiency_surveys', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      action: { type: Sequelize.STRING(40), allowNull: false },
      studentId: { type: Sequelize.STRING(20), allowNull: true },
      actor: { type: Sequelize.STRING(50), allowNull: true },
      detail: { type: Sequelize.JSON, allowNull: true },
      createdAt: { type: Sequelize.DATE, allowNull: false },
    });
    await queryInterface.addIndex('proficiency_survey_audits', ['surveyId', 'createdAt'], {
      name: 'idx_proficiency_survey_audit_survey',
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('proficiency_survey_audits');
    await queryInterface.dropTable('proficiency_survey_files');
    await queryInterface.dropTable('proficiency_survey_submissions');
    await queryInterface.dropTable('proficiency_survey_members');
    await queryInterface.dropTable('proficiency_survey_departments');
    await queryInterface.dropTable('proficiency_surveys');
  },
};
