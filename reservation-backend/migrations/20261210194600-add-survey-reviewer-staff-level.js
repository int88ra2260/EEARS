'use strict';

/**
 * 系所審核者只做英語能力調查，不帶其他後台職務。
 * 已有角色權限列的中心職務補上管理鍵。
 */

const MANAGE = 'can_manage_proficiency_survey';
const REVIEW = 'can_review_proficiency_survey';
const MANAGE_ROLES = ['admin', 'teacher:executive'];

async function grant(queryInterface, role, permission) {
  const [rows] = await queryInterface.sequelize.query(
    'SELECT COUNT(*) AS n FROM role_permissions WHERE role = :role',
    { replacements: { role } },
  );
  if (!Number(rows?.[0]?.n || 0)) return;
  await queryInterface.sequelize.query(
    `INSERT INTO role_permissions (role, permission, createdAt, updatedAt)
     SELECT :role, :permission, NOW(), NOW() FROM DUAL
     WHERE NOT EXISTS (
       SELECT 1 FROM role_permissions
       WHERE role = :role AND permission = :permission
     )`,
    { replacements: { role, permission } },
  );
}

module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(
      "ALTER TABLE `teachers` MODIFY `staffLevel` ENUM('event_lead','curriculum_lead','bestep_lead','deputy_manager','survey_reviewer') NULL COMMENT '行政職員職務（僅 role=office_staff）'",
    );
    for (const role of MANAGE_ROLES) {
      await grant(queryInterface, role, MANAGE);
      await grant(queryInterface, role, REVIEW);
    }
  },

  async down(queryInterface) {
    await queryInterface.bulkDelete('role_permissions', {
      permission: [MANAGE, REVIEW],
    });
    await queryInterface.sequelize.query(
      "UPDATE `teachers` SET `staffLevel` = NULL WHERE `staffLevel` = 'survey_reviewer'",
    );
    await queryInterface.sequelize.query(
      "ALTER TABLE `teachers` MODIFY `staffLevel` ENUM('event_lead','curriculum_lead','bestep_lead','deputy_manager') NULL COMMENT '行政職員職務（僅 role=office_staff）'",
    );
  },
};
