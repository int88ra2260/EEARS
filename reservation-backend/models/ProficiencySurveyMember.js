const { DataTypes } = require('sequelize');
const sequelize = require('../db');

const ProficiencySurveyMember = sequelize.define('ProficiencySurveyMember', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  surveyId: { type: DataTypes.INTEGER, allowNull: false },
  studentId: { type: DataTypes.STRING(20), allowNull: false },
  studentName: { type: DataTypes.STRING(120), allowNull: false, defaultValue: '' },
  departmentCode: { type: DataTypes.STRING(20), allowNull: true },
  departmentName: { type: DataTypes.STRING(120), allowNull: false, defaultValue: '' },
  college: { type: DataTypes.STRING(120), allowNull: true },
  admissionYear: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: true },
  grade: { type: DataTypes.TINYINT.UNSIGNED, allowNull: true },
  status: {
    type: DataTypes.ENUM(
      'not_submitted',
      'pending_review',
      'returned',
      'dept_confirmed',
      'confirmed_score',
      'confirmed_none',
      'ingest_failed',
    ),
    allowNull: false,
    defaultValue: 'not_submitted',
  },
  addedManually: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  removedAt: { type: DataTypes.DATE, allowNull: true },
  revision: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  confirmedByCenter: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
}, {
  tableName: 'proficiency_survey_members',
  indexes: [
    { unique: true, fields: ['surveyId', 'studentId'], name: 'uk_proficiency_survey_member' },
    { fields: ['surveyId', 'status'], name: 'idx_proficiency_survey_member_status' },
    { fields: ['surveyId', 'departmentCode'], name: 'idx_proficiency_survey_member_dept' },
  ],
});

module.exports = ProficiencySurveyMember;
