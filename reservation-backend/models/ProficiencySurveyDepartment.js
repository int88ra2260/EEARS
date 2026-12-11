const { DataTypes } = require('sequelize');
const sequelize = require('../db');

const ProficiencySurveyDepartment = sequelize.define('ProficiencySurveyDepartment', {
  code: { type: DataTypes.STRING(20), primaryKey: true },
  name: { type: DataTypes.STRING(120), allowNull: false },
  contactName: { type: DataTypes.STRING(50), allowNull: false, defaultValue: '' },
  email: { type: DataTypes.STRING(120), allowNull: false, defaultValue: '' },
  reviewerUsername: { type: DataTypes.STRING(50), allowNull: false, defaultValue: '' },
  codePending: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
}, {
  tableName: 'proficiency_survey_departments',
});

module.exports = ProficiencySurveyDepartment;
