const { DataTypes } = require('sequelize');
const sequelize = require('../db');

const ProficiencySurveyAudit = sequelize.define('ProficiencySurveyAudit', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  surveyId: { type: DataTypes.INTEGER, allowNull: false },
  action: { type: DataTypes.STRING(40), allowNull: false },
  studentId: { type: DataTypes.STRING(20), allowNull: true },
  actor: { type: DataTypes.STRING(50), allowNull: true },
  detail: { type: DataTypes.JSON, allowNull: true },
}, {
  tableName: 'proficiency_survey_audits',
  updatedAt: false,
  indexes: [
    { fields: ['surveyId', 'createdAt'], name: 'idx_proficiency_survey_audit_survey' },
  ],
});

module.exports = ProficiencySurveyAudit;
