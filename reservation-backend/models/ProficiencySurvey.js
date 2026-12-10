const { DataTypes } = require('sequelize');
const sequelize = require('../db');

const ProficiencySurvey = sequelize.define('ProficiencySurvey', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  semesterId: { type: DataTypes.STRING(12), allowNull: false },
  name: { type: DataTypes.STRING(120), allowNull: false },
  studentStart: { type: DataTypes.DATEONLY, allowNull: false },
  studentEnd: { type: DataTypes.DATEONLY, allowNull: false },
  reviewEnd: { type: DataTypes.DATEONLY, allowNull: false },
  notifyDepartments: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  status: {
    type: DataTypes.ENUM('draft', 'published', 'closed'),
    allowNull: false,
    defaultValue: 'draft',
  },
  rosterRule: { type: DataTypes.TEXT, allowNull: true },
  rosterGeneratedAt: { type: DataTypes.DATE, allowNull: true },
  publishedAt: { type: DataTypes.DATE, allowNull: true },
  closedAt: { type: DataTypes.DATE, allowNull: true },
  createdBy: { type: DataTypes.STRING(50), allowNull: true },
}, {
  tableName: 'proficiency_surveys',
  indexes: [
    { fields: ['semesterId', 'status'], name: 'idx_proficiency_surveys_semester_status' },
  ],
});

module.exports = ProficiencySurvey;
