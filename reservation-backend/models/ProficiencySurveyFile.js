const { DataTypes } = require('sequelize');
const sequelize = require('../db');

const ProficiencySurveyFile = sequelize.define('ProficiencySurveyFile', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  submissionId: { type: DataTypes.INTEGER, allowNull: false },
  storedName: { type: DataTypes.STRING(80), allowNull: false },
  originalName: { type: DataTypes.STRING(255), allowNull: false },
  mime: { type: DataTypes.STRING(80), allowNull: false },
  size: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
}, {
  tableName: 'proficiency_survey_files',
  indexes: [
    { fields: ['submissionId'], name: 'idx_proficiency_survey_file_submission' },
  ],
});

module.exports = ProficiencySurveyFile;
