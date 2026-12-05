const { DataTypes } = require('sequelize');
const sequelize = require('../db');

const EnglishTestRewardRecord = sequelize.define('EnglishTestRewardRecord', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  rewardType: {
    type: DataTypes.STRING(32),
    allowNull: false,
  },
  source: {
    type: DataTypes.STRING(20),
    allowNull: false,
  },
  studentId: {
    type: DataTypes.STRING(20),
    allowNull: false,
  },
  studentName: {
    type: DataTypes.STRING(100),
    allowNull: false,
  },
  academicYear: {
    type: DataTypes.STRING(8),
    allowNull: false,
  },
  semester: {
    type: DataTypes.STRING(2),
    allowNull: false,
  },
  identityType: {
    type: DataTypes.STRING(20),
    allowNull: true,
  },
  departmentGrade: {
    type: DataTypes.STRING(120),
    allowNull: true,
  },
  foreignLanguageMajor: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  departmentSubsidy: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  status: {
    type: DataTypes.STRING(32),
    allowNull: false,
  },
  amount: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  suggestedAmount: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  rewardedSkills: {
    type: DataTypes.STRING(32),
    allowNull: true,
  },
  decisionNote: {
    type: DataTypes.STRING(500),
    allowNull: true,
  },
  adminNote: {
    type: DataTypes.STRING(500),
    allowNull: true,
  },
  testName: {
    type: DataTypes.STRING(120),
    allowNull: true,
  },
  testScore: {
    type: DataTypes.STRING(40),
    allowNull: true,
  },
  coveredSkills: {
    type: DataTypes.STRING(32),
    allowNull: true,
  },
  listeningScore: { type: DataTypes.INTEGER, allowNull: true },
  readingScore: { type: DataTypes.INTEGER, allowNull: true },
  speakingScore: { type: DataTypes.INTEGER, allowNull: true },
  writingScore: { type: DataTypes.INTEGER, allowNull: true },
  listeningCefr: { type: DataTypes.STRING(8), allowNull: true },
  readingCefr: { type: DataTypes.STRING(8), allowNull: true },
  speakingCefr: { type: DataTypes.STRING(8), allowNull: true },
  writingCefr: { type: DataTypes.STRING(8), allowNull: true },
  scoreFileStored: { type: DataTypes.STRING(80), allowNull: true },
  scoreFileOriginal: { type: DataTypes.STRING(255), allowNull: true },
  scoreFileMime: { type: DataTypes.STRING(80), allowNull: true },
  importBatchId: { type: DataTypes.STRING(40), allowNull: true },
  submittedAt: { type: DataTypes.DATE, allowNull: true },
  receivedAt: { type: DataTypes.DATE, allowNull: true },
  reviewedAt: { type: DataTypes.DATE, allowNull: true },
  sentToCashierAt: { type: DataTypes.DATE, allowNull: true },
  reviewedByTeacherId: { type: DataTypes.INTEGER, allowNull: true },
}, {
  tableName: 'english_test_reward_records',
  indexes: [
    { fields: ['studentId', 'rewardType', 'status'], name: 'idx_etr_student_type_status' },
    { fields: ['academicYear', 'semester'], name: 'idx_etr_semester' },
    { fields: ['importBatchId'], name: 'idx_etr_import_batch' },
  ],
});

module.exports = EnglishTestRewardRecord;
