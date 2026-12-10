const { DataTypes } = require('sequelize');
const sequelize = require('../db');

const ProficiencySurveySubmission = sequelize.define('ProficiencySurveySubmission', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  memberId: { type: DataTypes.INTEGER, allowNull: false },
  hasScore: { type: DataTypes.BOOLEAN, allowNull: false },
  exams: { type: DataTypes.JSON, allowNull: true },
  declared: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  submittedAt: { type: DataTypes.DATE, allowNull: true },
  reviewNote: { type: DataTypes.STRING(500), allowNull: true },
  returnReason: { type: DataTypes.STRING(500), allowNull: true },
  reviewedAt: { type: DataTypes.DATE, allowNull: true },
  reviewedBy: { type: DataTypes.STRING(50), allowNull: true },
  ingestStatus: {
    type: DataTypes.ENUM('none', 'ingested', 'failed', 'skipped'),
    allowNull: false,
    defaultValue: 'none',
  },
  ingestError: { type: DataTypes.STRING(300), allowNull: true },
}, {
  tableName: 'proficiency_survey_submissions',
  indexes: [
    { fields: ['memberId'], name: 'idx_proficiency_survey_submission_member' },
  ],
});

module.exports = ProficiencySurveySubmission;
