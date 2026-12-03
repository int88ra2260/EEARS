'use strict';

const { DataTypes } = require('sequelize');
const sequelize = require('../db');

const LearningPartnerRewardAccount = sequelize.define('LearningPartnerRewardAccount', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  semester: {
    type: DataTypes.STRING(20),
    allowNull: false,
  },
  studentId: {
    type: DataTypes.STRING(50),
    allowNull: false,
  },
  studentName: {
    type: DataTypes.STRING(50),
    allowNull: false,
  },
  email: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
  teamId: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  teamName: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
  rank: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  rewardAmount: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  deadlineAt: {
    type: DataTypes.DATE,
    allowNull: false,
  },
  notificationBatchId: {
    type: DataTypes.STRING(64),
    allowNull: true,
  },
  notifiedAt: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  householdAddress: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  accountType: {
    type: DataTypes.ENUM('post_office', 'bank'),
    allowNull: true,
  },
  postOfficeCode: {
    type: DataTypes.STRING(30),
    allowNull: true,
  },
  postAccountNumber: {
    type: DataTypes.STRING(50),
    allowNull: true,
  },
  bankNameAndCode: {
    type: DataTypes.STRING(120),
    allowNull: true,
  },
  bankBranchNameAndCode: {
    type: DataTypes.STRING(120),
    allowNull: true,
  },
  bankAccountNumber: {
    type: DataTypes.STRING(50),
    allowNull: true,
  },
  submittedAt: {
    type: DataTypes.DATE,
    allowNull: true,
  },
}, {
  tableName: 'learning_partner_reward_accounts',
  timestamps: true,
  indexes: [
    { unique: true, fields: ['semester', 'studentId'] },
    { fields: ['semester', 'rank'] },
    { fields: ['semester', 'submittedAt'] },
    { fields: ['notificationBatchId'] },
  ],
});

module.exports = LearningPartnerRewardAccount;
