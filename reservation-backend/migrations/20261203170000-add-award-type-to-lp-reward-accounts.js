'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.addColumn('learning_partner_reward_accounts', 'awardType', {
        type: Sequelize.ENUM('rank', 'individual_special'),
        allowNull: false,
        defaultValue: 'rank',
        comment: '名次獎 / 個人特別獎（同一學生可各一筆）',
      }, { transaction });

      await queryInterface.sequelize.query(
        'ALTER TABLE `learning_partner_reward_accounts` MODIFY `teamId` INT NULL',
        { transaction }
      );
      await queryInterface.sequelize.query(
        "ALTER TABLE `learning_partner_reward_accounts` MODIFY `rank` INT NULL COMMENT '團體名次獎名次；個人特別獎為 null'",
        { transaction }
      );

      await queryInterface.removeIndex(
        'learning_partner_reward_accounts',
        'uk_lp_reward_accounts_semester_student',
        { transaction }
      );

      await queryInterface.addIndex(
        'learning_partner_reward_accounts',
        ['semester', 'studentId', 'awardType'],
        {
          unique: true,
          name: 'uk_lp_reward_accounts_semester_student_award',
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
        'uk_lp_reward_accounts_semester_student_award',
        { transaction }
      );

      await queryInterface.addIndex(
        'learning_partner_reward_accounts',
        ['semester', 'studentId'],
        {
          unique: true,
          name: 'uk_lp_reward_accounts_semester_student',
          transaction,
        }
      );

      await queryInterface.sequelize.query(
        'UPDATE `learning_partner_reward_accounts` SET `rank` = 0 WHERE `rank` IS NULL',
        { transaction }
      );
      await queryInterface.sequelize.query(
        'UPDATE `learning_partner_reward_accounts` SET `teamId` = 0 WHERE `teamId` IS NULL',
        { transaction }
      );
      await queryInterface.sequelize.query(
        "ALTER TABLE `learning_partner_reward_accounts` MODIFY `rank` INT NOT NULL COMMENT '團體名次獎名次'",
        { transaction }
      );
      await queryInterface.sequelize.query(
        'ALTER TABLE `learning_partner_reward_accounts` MODIFY `teamId` INT NOT NULL',
        { transaction }
      );

      await queryInterface.removeColumn('learning_partner_reward_accounts', 'awardType', { transaction });

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};
