'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.addColumn('learning_partner_reward_accounts', 'isTest', {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        comment: '測試／DEMO 資料，不納入正式核銷名單與匯出',
      }, { transaction });

      await queryInterface.sequelize.query(
        "UPDATE `learning_partner_reward_accounts` SET `isTest` = 1 WHERE `studentId` = 'EMICENTER'",
        { transaction }
      );

      await queryInterface.addIndex(
        'learning_partner_reward_accounts',
        ['semester', 'isTest'],
        {
          name: 'idx_lp_reward_accounts_semester_is_test',
          transaction,
        }
      );

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.removeIndex(
        'learning_partner_reward_accounts',
        'idx_lp_reward_accounts_semester_is_test',
        { transaction }
      );
      await queryInterface.removeColumn('learning_partner_reward_accounts', 'isTest', { transaction });
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};
