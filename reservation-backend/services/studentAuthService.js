const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Op } = require('sequelize');
const { StudentAccount } = require('../models');
const { secretKey } = require('../config/jwtSecret');
const {
  validateStudentId,
  validateName,
  validateEmail,
} = require('../utils/validators');
const { assertEmailVerifiedToken } = require('./studentAccountEmailVerificationService');
const { findOfficialIdentity } = require('./studentIdentityRosterService');
const { compactPersonName, normalizePersonName, isCampusPersonName } = require('../utils/personName');
const {
  savePendingReview,
  findPendingByStudentId,
  replacePending,
} = require('./studentAccountReviewService');
const loginAccountCooldown = require('../utils/loginAccountCooldown');
const nsysuSsoClient = require('./nsysuSsoClient');
const { fromStuAttr } = require('./campusProfile');

const TOKEN_TYP = 'student';
const TOKEN_EXPIRES_IN = '12h';
const BCRYPT_ROUNDS = 12;
const CAMPUS_SSO_PROVIDER = 'nsysu-sso';
const CAMPUS_SSO_HOME = 'https://sso.nsysu.edu.tw';
const CAMPUS_STAT_COD = '1;2';
const CAMPUS_EMAIL_SETUP_PURPOSE = 'campus_email_setup';

function httpError(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

function normalizeStudentId(value) {
  return String(value || '').trim().toUpperCase();
}

/** 調查介面測試帳號。不走單一入口，改對 student_accounts 的密碼。 */
const LOCAL_TEST_STUDENT_IDS = new Set(['EMICENTER']);

function isLocalTestStudentId(studentId) {
  return LOCAL_TEST_STUDENT_IDS.has(normalizeStudentId(studentId));
}

function studentLoginChannel(studentId, campusSsoEnabled) {
  if (isLocalTestStudentId(studentId)) return 'password';
  return campusSsoEnabled ? 'campus_sso' : 'password';
}

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function normalizeName(value) {
  return compactPersonName(value);
}

function cooldownKey(studentId) {
  return `student:${normalizeStudentId(studentId)}`;
}

function toPublicAccount(account) {
  return {
    id: account.id,
    studentId: account.studentId,
    name: account.name,
    email: account.email,
    status: account.status,
    ssoLinked: Boolean(account.ssoProvider && account.ssoSubject),
    ssoProvider: account.ssoProvider || null,
    emailVerifiedAt: account.emailVerifiedAt || null,
  };
}

function signStudentToken(account) {
  return jwt.sign({
    typ: TOKEN_TYP,
    id: account.id,
    studentId: account.studentId,
    name: account.name,
    email: account.email,
  }, secretKey, { expiresIn: TOKEN_EXPIRES_IN });
}

function assertLocalPassword(password) {
  const value = String(password || '');
  if (value.length < 8 || value.length > 72) {
    throw httpError(400, 'INVALID_PASSWORD', '密碼需為 8 到 72 個字元');
  }
}

function assertProfile({ studentId, name, email }) {
  if (!validateStudentId(studentId)) {
    throw httpError(400, 'INVALID_STUDENT_ID', '學號格式不正確');
  }
  if (!validateName(name)) {
    throw httpError(400, 'INVALID_NAME', '姓名只能包含中文、英文與空格');
  }
  if (!email || email.length > 100 || !validateEmail(email)) {
    throw httpError(400, 'INVALID_EMAIL', '請輸入有效的電子郵件');
  }
}

async function registerAccount({ studentId, name, email, password, emailVerificationToken }) {
  const normalized = {
    studentId: normalizeStudentId(studentId),
    name: normalizeName(name),
    email: normalizeEmail(email),
  };
  assertProfile(normalized);
  assertEmailVerifiedToken({ token: emailVerificationToken, email: normalized.email });
  assertLocalPassword(password);
  if (normalizeStudentId(password) === normalized.studentId || password === normalized.email) {
    throw httpError(400, 'INVALID_PASSWORD', '密碼不能與學號或信箱相同');
  }

  const existing = await StudentAccount.findOne({
    where: {
      [Op.or]: [
        { studentId: normalized.studentId },
        { email: normalized.email },
      ],
    },
  });
  if (existing) {
    if (existing.studentId === normalized.studentId) {
      throw httpError(409, 'STUDENT_ACCOUNT_EXISTS', '此學號已建立帳號，請直接登入');
    }
    throw httpError(409, 'STUDENT_EMAIL_EXISTS', '此信箱已建立帳號，請直接登入');
  }

  const identity = await findOfficialIdentity(normalized.studentId);
  if (identity.conflict) {
    throw httpError(409, 'STUDENT_IDENTITY_CONFLICT', '這個學號的名冊姓名不一致，請聯絡英語中心');
  }
  if (identity.covered && identity.name !== normalizePersonName(normalized.name)) {
    throw httpError(400, 'STUDENT_IDENTITY_MISMATCH', '學號與姓名不符，請核對後再試');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  if (!identity.covered) {
    await savePendingReview({ ...normalized, passwordHash });
    return { pending: true };
  }
  const now = new Date();
  try {
    const account = await StudentAccount.create({
      ...normalized,
      passwordHash,
      status: 'active',
      passwordChangedAt: now,
    });
    await replacePending({ studentId: normalized.studentId, email: normalized.email });
    return account;
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      throw httpError(409, 'STUDENT_ACCOUNT_EXISTS', '此學號或信箱已建立帳號，請直接登入');
    }
    throw error;
  }
}

async function loginAccount({ studentId, password }) {
  const normalizedId = normalizeStudentId(studentId);
  const key = cooldownKey(normalizedId);
  const cooldown = loginAccountCooldown.checkLoginCooldown(key);
  if (cooldown.blocked) {
    const err = httpError(429, 'LOGIN_COOLDOWN', '登入失敗次數過多，請稍後再試');
    err.retryAfterSeconds = cooldown.retryAfterSeconds;
    throw err;
  }
  if (!normalizedId || !password) {
    throw httpError(400, 'MISSING_CREDENTIALS', '請輸入學號與密碼');
  }

  const account = await StudentAccount.findOne({ where: { studentId: normalizedId } });
  const hash = account && account.passwordHash;
  const passwordOk = hash ? await bcrypt.compare(String(password), hash) : false;
  if (!account || account.status !== 'active' || !passwordOk) {
    if (!account) {
      const pending = await findPendingByStudentId(normalizedId);
      const pendingOk = pending && pending.passwordHash
        ? await bcrypt.compare(String(password), pending.passwordHash)
        : false;
      if (pendingOk) {
        throw httpError(403, 'STUDENT_ACCOUNT_PENDING', '這個學號尚在確認，確認完成前無法登入');
      }
    }
    loginAccountCooldown.recordLoginFailure(key);
    throw httpError(401, 'INVALID_CREDENTIALS', '學號或密碼錯誤');
  }

  loginAccountCooldown.clearLoginCooldown(key);
  await account.update({ lastLoginAt: new Date() });
  return account;
}

async function changePassword({ accountId, currentPassword, newPassword }) {
  if (nsysuSsoClient.isEnabled()) {
    throw httpError(400, 'CAMPUS_PASSWORD_MANAGED', '登入密碼由單一入口管理，請到單一入口修改');
  }
  const account = await StudentAccount.findByPk(accountId);
  if (!account || account.status !== 'active') {
    throw httpError(401, 'STUDENT_AUTH_REQUIRED', '請重新登入');
  }
  if (!account.passwordHash) {
    throw httpError(400, 'PASSWORD_LOGIN_UNAVAILABLE', '此帳號目前無法在這裡變更密碼，請聯絡英語中心');
  }
  const matches = await bcrypt.compare(String(currentPassword || ''), account.passwordHash);
  if (!matches) {
    throw httpError(400, 'INVALID_PASSWORD', '目前密碼不正確');
  }
  return replaceLocalPassword(account, newPassword);
}

async function replaceLocalPassword(account, newPassword) {
  if (!account || account.status !== 'active' || !account.passwordHash) {
    throw httpError(400, 'PASSWORD_LOGIN_UNAVAILABLE', '此帳號目前無法在這裡重設密碼');
  }
  assertLocalPassword(newPassword);
  if (normalizeStudentId(newPassword) === account.studentId || newPassword === account.email) {
    throw httpError(400, 'INVALID_PASSWORD', '密碼不能與學號或信箱相同');
  }
  const same = await bcrypt.compare(String(newPassword), account.passwordHash);
  if (same) {
    throw httpError(400, 'INVALID_PASSWORD', '新密碼不能與目前密碼相同');
  }
  const passwordChangedAt = new Date();
  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  await account.update({ passwordHash, passwordChangedAt });
  loginAccountCooldown.clearLoginCooldown(cooldownKey(account.studentId));
  return account;
}

function campusPasswordUpdateError(status) {
  const needsUpdate = status === 'NO_NODATA' || status === 'NO_EXPIRE';
  if (!needsUpdate) return null;
  const err = httpError(
    403,
    'CAMPUS_PASSWORD_UPDATE_REQUIRED',
    '你的單一入口密碼需要先更新。請到單一入口改密碼後，再回到這裡登入。',
  );
  err.redirectUrl = CAMPUS_SSO_HOME;
  return err;
}

function campusProfileFor(profile, savedProfile) {
  const fromCampus = fromStuAttr(profile);
  const saved = savedProfile && typeof savedProfile === 'object' ? savedProfile : {};
  const merged = { ...saved };
  Object.entries(fromCampus).forEach(([key, value]) => {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      merged[key] = value;
    }
  });
  return merged;
}

async function upsertCampusAccount(profile) {
  const studentId = normalizeStudentId(profile.STUID);
  const name = normalizeName(profile.CNAME);
  const email = normalizeEmail(profile.EMAIL);
  const statCod = String(profile.STAT_COD || '').trim();
  if (statCod && !CAMPUS_STAT_COD.split(';').includes(statCod)) {
    throw httpError(403, 'CAMPUS_STUDENT_INACTIVE', '此學號目前不是在學狀態，無法登入');
  }
  if (!validateStudentId(studentId) || !name) {
    throw httpError(400, 'SSO_BAD_PROFILE', '單一入口沒有回傳完整的學號與姓名');
  }
  if (!isCampusPersonName(name)) {
    throw httpError(400, 'SSO_BAD_PROFILE', '單一入口回傳的姓名含有無法使用的字元');
  }

  const now = new Date();
  const ssoPatch = {
    name,
    ssoProvider: CAMPUS_SSO_PROVIDER,
    ssoSubject: studentId,
    lastLoginAt: now,
    passwordHash: null,
    passwordChangedAt: null,
  };
  const account = await StudentAccount.findOne({ where: { studentId } });
  if (account) {
    if (account.status !== 'active') {
      throw httpError(403, 'STUDENT_ACCOUNT_INACTIVE', '此學號目前無法登入，請聯絡英語中心');
    }
    await account.update(ssoPatch);
    Object.assign(account, ssoPatch);
    return account;
  }

  if (!email || email.length > 100 || !validateEmail(email)) {
    const err = httpError(409, 'CAMPUS_EMAIL_REQUIRED', '單一入口沒有可用的信箱。請驗證一個常收信的信箱後再完成登入。');
    err.setupToken = signCampusEmailSetup({ studentId, name });
    err.studentId = studentId;
    err.name = name;
    throw err;
  }
  const emailOwner = await StudentAccount.findOne({ where: { email } });
  if (emailOwner && emailOwner.studentId !== studentId) {
    throw httpError(409, 'STUDENT_EMAIL_EXISTS', '這個信箱已綁在別的學號，請聯絡英語中心');
  }

  try {
    const created = await StudentAccount.create({
      studentId,
      name,
      email,
      passwordHash: null,
      status: 'active',
      ssoProvider: CAMPUS_SSO_PROVIDER,
      ssoSubject: studentId,
      lastLoginAt: now,
    });
    await replacePending({ studentId, email });
    return created;
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      throw httpError(409, 'STUDENT_ACCOUNT_EXISTS', '此學號或信箱已建立帳號，請聯絡英語中心');
    }
    throw error;
  }
}

function signCampusEmailSetup({ studentId, name }) {
  return jwt.sign({
    purpose: CAMPUS_EMAIL_SETUP_PURPOSE,
    studentId,
    name,
  }, secretKey, { expiresIn: '30m' });
}

function readCampusEmailSetup(token) {
  let payload;
  try {
    payload = jwt.verify(String(token || ''), secretKey);
  } catch (_) {
    throw httpError(400, 'CAMPUS_EMAIL_SETUP_INVALID', '請重新登入後再驗證信箱');
  }
  if (payload.purpose !== CAMPUS_EMAIL_SETUP_PURPOSE || !payload.studentId || !payload.name) {
    throw httpError(400, 'CAMPUS_EMAIL_SETUP_INVALID', '請重新登入後再驗證信箱');
  }
  return payload;
}

async function completeCampusEmailSetup({ setupToken, email, emailVerificationToken }) {
  const payload = readCampusEmailSetup(setupToken);
  assertEmailVerifiedToken({ token: emailVerificationToken, email });
  const account = await upsertCampusAccount({
    STUID: payload.studentId,
    CNAME: payload.name,
    EMAIL: email,
    STAT_COD: '',
  });
  const emailVerifiedAt = new Date();
  await account.update({ emailVerifiedAt });
  Object.assign(account, { emailVerifiedAt });
  return account;
}

async function refreshCampusProfile({ studentId, password }, sso = nsysuSsoClient) {
  const normalizedId = normalizeStudentId(studentId);
  const key = cooldownKey(normalizedId);
  const cooldown = loginAccountCooldown.checkLoginCooldown(key);
  if (cooldown.blocked) {
    const err = httpError(429, 'LOGIN_COOLDOWN', '嘗試次數過多，請稍後再試');
    err.retryAfterSeconds = cooldown.retryAfterSeconds;
    throw err;
  }
  if (!password) {
    throw httpError(400, 'MISSING_CREDENTIALS', '請輸入單一入口密碼');
  }
  const account = await StudentAccount.findOne({ where: { studentId: normalizedId, status: 'active' } });
  if (!account) {
    throw httpError(401, 'STUDENT_AUTH_REQUIRED', '請重新登入');
  }

  let authenticated = false;
  try {
    authenticated = await sso.authStu({ stuid: normalizedId, password, statCod: CAMPUS_STAT_COD });
  } catch (error) {
    const err = httpError(503, 'SSO_UNAVAILABLE', '單一入口暫時無法連線，請稍後再試');
    err.cause = error;
    throw err;
  }
  if (!authenticated) {
    loginAccountCooldown.recordLoginFailure(key);
    throw httpError(401, 'INVALID_CREDENTIALS', '單一入口密碼不正確');
  }

  let passwordStatus = '';
  try {
    passwordStatus = String(await sso.verifyPasswordExpired(normalizedId) || '').trim().toUpperCase();
  } catch (error) {
    const err = httpError(503, 'SSO_UNAVAILABLE', '單一入口暫時無法連線，請稍後再試');
    err.cause = error;
    throw err;
  }
  const updateRequired = campusPasswordUpdateError(passwordStatus);
  if (updateRequired) throw updateRequired;
  if (passwordStatus !== 'OK') {
    throw httpError(503, 'SSO_UNAVAILABLE', '單一入口暫時無法確認密碼狀態，請稍後再試');
  }

  let profile = null;
  try {
    profile = await sso.getStuAttr({
      stuid: normalizedId,
      password,
      statCod: CAMPUS_STAT_COD,
      attrs: nsysuSsoClient.STUDENT_ATTRS,
    });
  } catch (error) {
    const err = httpError(503, 'SSO_UNAVAILABLE', '單一入口暫時無法連線，請稍後再試');
    err.cause = error;
    throw err;
  }
  if (!profile || normalizeStudentId(profile.STUID) !== normalizedId) {
    throw httpError(503, 'SSO_UNAVAILABLE', '單一入口沒有回傳報名需要的學籍，請稍後再試');
  }

  const campusProfile = {
    ...campusProfileFor(profile, account.campusProfile),
    fetchedAt: new Date().toISOString(),
  };
  await account.update({ campusProfile });
  Object.assign(account, { campusProfile });
  loginAccountCooldown.clearLoginCooldown(key);
  return campusProfile;
}

async function changeNotificationEmail({ accountId, email, emailVerificationToken }) {
  const account = await StudentAccount.findByPk(accountId);
  if (!account || account.status !== 'active') {
    throw httpError(401, 'STUDENT_AUTH_REQUIRED', '請重新登入');
  }
  const normalized = normalizeEmail(email);
  assertEmailVerifiedToken({ token: emailVerificationToken, email: normalized });
  const owner = await StudentAccount.findOne({ where: { email: normalized } });
  if (owner && owner.id !== account.id) {
    throw httpError(409, 'STUDENT_EMAIL_EXISTS', '此信箱已建立帳號，請換一個信箱');
  }
  const emailVerifiedAt = new Date();
  await account.update({ email: normalized, emailVerifiedAt });
  Object.assign(account, { email: normalized, emailVerifiedAt });
  return account;
}

async function loginWithCampusSso({ studentId, password }, sso = nsysuSsoClient) {
  const normalizedId = normalizeStudentId(studentId);
  const key = cooldownKey(normalizedId);
  const cooldown = loginAccountCooldown.checkLoginCooldown(key);
  if (cooldown.blocked) {
    const err = httpError(429, 'LOGIN_COOLDOWN', '登入失敗次數過多，請稍後再試');
    err.retryAfterSeconds = cooldown.retryAfterSeconds;
    throw err;
  }
  if (!validateStudentId(normalizedId) || !password) {
    throw httpError(400, 'MISSING_CREDENTIALS', '請輸入學號與單一入口密碼');
  }

  let authenticated = false;
  try {
    authenticated = await sso.authStu({ stuid: normalizedId, password, statCod: CAMPUS_STAT_COD });
  } catch (error) {
    const err = httpError(503, 'SSO_UNAVAILABLE', '單一入口暫時無法連線，請稍後再試');
    err.cause = error;
    throw err;
  }
  if (!authenticated) {
    loginAccountCooldown.recordLoginFailure(key);
    throw httpError(401, 'INVALID_CREDENTIALS', '學號或密碼錯誤');
  }

  let passwordStatus = '';
  try {
    passwordStatus = String(await sso.verifyPasswordExpired(normalizedId) || '').trim().toUpperCase();
  } catch (error) {
    const err = httpError(503, 'SSO_UNAVAILABLE', '單一入口暫時無法連線，請稍後再試');
    err.cause = error;
    throw err;
  }
  const updateRequired = campusPasswordUpdateError(passwordStatus);
  if (updateRequired) throw updateRequired;
  if (passwordStatus !== 'OK') {
    throw httpError(503, 'SSO_UNAVAILABLE', '單一入口暫時無法確認密碼狀態，請稍後再試');
  }

  let profile = null;
  try {
    profile = await sso.getStuAttr({
      stuid: normalizedId,
      password,
      statCod: CAMPUS_STAT_COD,
      attrs: nsysuSsoClient.AUTH_ATTRS,
    });
  } catch (error) {
    const err = httpError(503, 'SSO_UNAVAILABLE', '單一入口暫時無法連線，請稍後再試');
    err.cause = error;
    throw err;
  }
  if (!profile) {
    throw httpError(503, 'SSO_UNAVAILABLE', '單一入口沒有回傳個人資料，請稍後再試');
  }

  const account = await upsertCampusAccount(profile);
  loginAccountCooldown.clearLoginCooldown(key);
  return account;
}

async function findActiveBySso(provider, subject) {
  const ssoProvider = String(provider || '').trim();
  const ssoSubject = String(subject || '').trim();
  if (!ssoProvider || !ssoSubject) return null;
  return StudentAccount.findOne({
    where: { ssoProvider, ssoSubject, status: 'active' },
  });
}

module.exports = {
  TOKEN_TYP,
  normalizeStudentId,
  isLocalTestStudentId,
  studentLoginChannel,
  normalizeEmail,
  normalizeName,
  toPublicAccount,
  signStudentToken,
  registerAccount,
  loginAccount,
  loginWithCampusSso,
  refreshCampusProfile,
  completeCampusEmailSetup,
  changeNotificationEmail,
  changePassword,
  replaceLocalPassword,
  findActiveBySso,
};
