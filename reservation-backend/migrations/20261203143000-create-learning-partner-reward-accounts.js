'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('learning_partner_reward_accounts', {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false,
      },
      semester: {
        type: Sequelize.STRING(20),
        allowNull: false,
        comment: '學期（如 114-2）',
      },
      studentId: {
        type: Sequelize.STRING(50),
        allowNull: false,
      },
      studentName: {
        type: Sequelize.STRING(50),
        allowNull: false,
      },
      email: {
        type: Sequelize.STRING(100),
        allowNull: true,
        comment: '寄信用信箱（來自團體成員／個人報名）',
      },
      teamId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'learning_partner_teams',
          key: 'id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT',
      },
      teamName: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      rank: {
        type: Sequelize.INTEGER,
        allowNull: false,
        comment: '團體名次獎名次',
      },
      rewardAmount: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
        comment: '名次獎金額（元）',
      },
      deadlineAt: {
        type: Sequelize.DATE,
        allowNull: false,
        comment: '帳戶資料填寫截止（當日 23:59:59 Asia/Taipei）',
      },
      notificationBatchId: {
        type: Sequelize.STRING(64),
        allowNull: true,
      },
      notifiedAt: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      householdAddress: {
        type: Sequelize.STRING(255),
        allowNull: true,
        comment: '戶籍地址',
      },
      accountType: {
        type: Sequelize.ENUM('post_office', 'bank'),
        allowNull: true,
        comment: '郵局或銀行（擇一）',
      },
      postOfficeCode: {
        type: Sequelize.STRING(30),
        allowNull: true,
        comment: '郵局局號',
      },
      postAccountNumber: {
        type: Sequelize.STRING(50),
        allowNull: true,
        comment: '郵局帳號',
      },
      bankNameAndCode: {
        type: Sequelize.STRING(120),
        allowNull: true,
        comment: '全名銀行名稱與代碼',
      },
      bankBranchNameAndCode: {
        type: Sequelize.STRING(120),
        allowNull: true,
        comment: '分行名稱與代碼',
      },
      bankAccountNumber: {
        type: Sequelize.STRING(50),
        allowNull: true,
        comment: '銀行帳號',
      },
      submittedAt: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      createdAt: {
        type: Sequelize.DATE,
        allowNull: false,
      },
      updatedAt: {
        type: Sequelize.DATE,
        allowNull: false,
      },
    });

    await queryInterface.addIndex('learning_partner_reward_accounts', ['semester', 'studentId'], {
      unique: true,
      name: 'uk_lp_reward_accounts_semester_student',
    });
    await queryInterface.addIndex('learning_partner_reward_accounts', ['semester', 'rank'], {
      name: 'idx_lp_reward_accounts_semester_rank',
    });
    await queryInterface.addIndex('learning_partner_reward_accounts', ['semester', 'submittedAt'], {
      name: 'idx_lp_reward_accounts_semester_submitted',
    });
    await queryInterface.addIndex('learning_partner_reward_accounts', ['notificationBatchId'], {
      name: 'idx_lp_reward_accounts_batch',
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('learning_partner_reward_accounts');
  },
};
