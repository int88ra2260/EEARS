const jwt = require('jsonwebtoken');
const { signStaffToken, STAFF_TOKEN_EXPIRES_IN } = require('../config/staffToken');

describe('staff token', () => {
  test('expires one hour after it is signed', () => {
    expect(STAFF_TOKEN_EXPIRES_IN).toBe('1h');
    const token = signStaffToken({ id: 1, role: 'admin', user: 'admin' });
    const decoded = jwt.decode(token);
    expect(decoded.exp - decoded.iat).toBe(60 * 60);
  });
});
