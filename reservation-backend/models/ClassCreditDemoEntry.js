'use strict';

const { DataTypes } = require('sequelize');
const sequelize = require('../db');

/**
 * 中心測試帳 EMICENTER 的課堂加分示範資料。
 * 不寫入預約、簽到或正式時數調整，也不納入班級統計。
 */
const ClassCreditDemoEntry = sequelize.define(
  'ClassCreditDemoEntry',
  {
    id: {
      type: DataTypes.INTEGER.UNSIGNED,
      autoIncrement: true,
      primaryKey: true,
    },
    demoKey: {
      type: DataTypes.STRING(80),
      allowNull: false,
      unique: true,
      field: 'demo_key',
    },
    semester: {
      type: DataTypes.STRING(20),
      allowNull: false,
    },
    studentId: {
      type: DataTypes.STRING(50),
      allowNull: false,
      field: 'student_id',
    },
    entryType: {
      type: DataTypes.STRING(20),
      allowNull: false,
      field: 'entry_type',
      comment: 'activity 或 adjustment',
    },
    eventName: {
      type: DataTypes.STRING(200),
      allowNull: true,
      field: 'event_name',
    },
    eventType: {
      type: DataTypes.STRING(50),
      allowNull: true,
      field: 'event_type',
    },
    eventDate: {
      type: DataTypes.DATEONLY,
      allowNull: true,
      field: 'event_date',
    },
    startTime: {
      type: DataTypes.STRING(8),
      allowNull: true,
      field: 'start_time',
    },
    hours: {
      type: DataTypes.DECIMAL(8, 2),
      allowNull: false,
    },
    note: {
      type: DataTypes.STRING(200),
      allowNull: true,
    },
  },
  {
    tableName: 'class_credit_demo_entries',
    underscored: true,
    timestamps: true,
    indexes: [
      {
        fields: ['semester', 'student_id'],
        name: 'class_credit_demo_entries_student_semester',
      },
    ],
  },
);

module.exports = ClassCreditDemoEntry;
