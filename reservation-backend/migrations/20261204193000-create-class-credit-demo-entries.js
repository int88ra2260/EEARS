'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tables = await queryInterface.showAllTables();
    const names = tables.map((t) => (typeof t === 'string' ? t : t.tableName || t.name || '')).map((s) => String(s).toLowerCase());
    if (names.includes('class_credit_demo_entries')) return;

    await queryInterface.createTable('class_credit_demo_entries', {
      id: {
        type: Sequelize.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
      },
      demo_key: {
        type: Sequelize.STRING(80),
        allowNull: false,
        unique: true,
      },
      semester: {
        type: Sequelize.STRING(20),
        allowNull: false,
      },
      student_id: {
        type: Sequelize.STRING(50),
        allowNull: false,
      },
      entry_type: {
        type: Sequelize.STRING(20),
        allowNull: false,
        comment: 'activity 或 adjustment。僅供測試帳，不進正式統計',
      },
      event_name: {
        type: Sequelize.STRING(200),
        allowNull: true,
      },
      event_type: {
        type: Sequelize.STRING(50),
        allowNull: true,
      },
      event_date: {
        type: Sequelize.DATEONLY,
        allowNull: true,
      },
      start_time: {
        type: Sequelize.STRING(8),
        allowNull: true,
      },
      hours: {
        type: Sequelize.DECIMAL(8, 2),
        allowNull: false,
      },
      note: {
        type: Sequelize.STRING(200),
        allowNull: true,
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
      updated_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'),
      },
    });

    await queryInterface.addIndex('class_credit_demo_entries', ['semester', 'student_id'], {
      name: 'class_credit_demo_entries_student_semester',
    });
  },

  async down(queryInterface) {
    const tables = await queryInterface.showAllTables();
    const names = tables.map((t) => (typeof t === 'string' ? t : t.tableName || t.name || '')).map((s) => String(s).toLowerCase());
    if (!names.includes('class_credit_demo_entries')) return;
    await queryInterface.dropTable('class_credit_demo_entries');
  },
};
