const jwt = require('jsonwebtoken');
const { secretKey } = require('./jwtSecret');

/** 後台帳號 JWT 有效時間。登入與自行改密碼後重新簽發都用這個值。 */
const STAFF_TOKEN_EXPIRES_IN = '1h';

function signStaffToken(payload) {
  return jwt.sign(payload, secretKey, { expiresIn: STAFF_TOKEN_EXPIRES_IN });
}

module.exports = {
  STAFF_TOKEN_EXPIRES_IN,
  signStaffToken,
};
