'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.addColumn('learning_partner_reward_accounts', 'passbookImageFile', {
        type: Sequelize.STRING(120),
        allowNull: true,
        comment: '存摺照片私有儲存檔名（伺服器產生，不對外提供靜態路徑）',
      }, { transaction });
      await queryInterface.addColumn('learning_partner_reward_accounts', 'passbookImageMime', {
        type: Sequelize.STRING(50),
        allowNull: true,
      }, { transaction });
      await queryInterface.addColumn('learning_partner_reward_accounts', 'passbookImageUploadedAt', {
        type: Sequelize.DATE,
        allowNull: true,
      }, { transaction });
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.removeColumn('learning_partner_reward_accounts', 'passbookImageUploadedAt', { transaction });
      await queryInterface.removeColumn('learning_partner_reward_accounts', 'passbookImageMime', { transaction });
      await queryInterface.removeColumn('learning_partner_reward_accounts', 'passbookImageFile', { transaction });
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};
