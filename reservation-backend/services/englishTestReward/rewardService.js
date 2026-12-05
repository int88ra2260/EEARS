'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Op } = require('sequelize');
const { v4: uuidv4 } = require('uuid');
const XLSX = require('xlsx');
const { EnglishTestRewardRecord, sequelize } = require('../../models');
const auditLogService = require('../auditLogService');
const { safeNormalizeFilename } = require('../learningJourney/utils/safeNormalizeFilename');
const { evaluateApplication } = require('./eligibility');
const { isApplicationWindowOpen, isStudentPortalVisible, semesterOf } = require('./calendar');
const { TEMPLATE_HEADERS, TEMPLATE_NOTES, normalizeRows, planImport } = require('./rewardImport');

const UPLOAD_DIR = path.resolve(__dirname, '../../private/english-test-rewards');
const ALLOWED_EXT = new Set(['.pdf', '.jpg', '.jpeg', '.png', '.webp']);
const TRANSITIONS = Object.freeze({
  submitted: ['received', 'rejected'],
  received: ['approved', 'rejected'],
  approved: ['sent_to_cashier', 'rejected'],
  rejected: [],
  sent_to_cashier: [],
});

class RewardError extends Error {
  constructor(statusCode, code, message, extra) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.extra = extra || null;
  }
}

function ensureUploadDir() {
  if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

function clip(value, max) {
  const text = String(value == null ? '' : value).trim();
  if (!text) return null;
  return text.slice(0, max);
}

function asBool(value) {
  if (value === true || value === 1) return true;
  const text = String(value == null ? '' : value).trim().toLowerCase();
  if (['true', '1', 'yes', '是'].includes(text)) return true;
  if (['false', '0', 'no', '否', ''].includes(text)) return false;
  return null;
}

function parseScore(value) {
  if (value == null || value === '') return null;
  const text = String(value).trim();
  if (!/^\d+$/.test(text)) return NaN;
  const score = Number(text);
  if (score > 1000) return NaN;
  return score;
}

function parseAmount(value) {
  if (value == null || value === '') return null;
  const text = String(value).trim();
  if (!/^\d+$/.test(text)) return NaN;
  const amount = Number(text);
  if (amount < 1 || amount > 100000) return NaN;
  return amount;
}

function scoresFromBody(body) {
  return {
    listening: parseScore(body.listeningScore),
    reading: parseScore(body.readingScore),
    speaking: parseScore(body.speakingScore),
    writing: parseScore(body.writingScore),
  };
}

function cefrOrNull(value) {
  const text = clip(value, 8);
  if (!text) return null;
  if (!/^B[12]\+?$|^C[12]\+?$|^A[12]\+?$/i.test(text)) return null;
  return text.toUpperCase();
}

function storedFileName(originalName) {
  const safe = safeNormalizeFilename(originalName || '');
  const ext = path.extname(safe).toLowerCase();
  if (!ALLOWED_EXT.has(ext)) return null;
  return `${Date.now()}-${uuidv4().slice(0, 8)}${ext}`;
}

function resolveStoredFile(storedName) {
  const base = path.basename(String(storedName || ''));
  if (!base || base !== storedName || !/^[\w.-]+$/.test(base)) return null;
  const full = path.resolve(UPLOAD_DIR, base);
  if (!full.startsWith(`${UPLOAD_DIR}${path.sep}`)) return null;
  return full;
}

function unlinkStored(storedName) {
  const full = resolveStoredFile(storedName);
  if (!full) return;
  fs.promises.unlink(full).catch(() => {});
}

async function withStudentLock(studentId, fn) {
  const dialect = sequelize.getDialect();
  if (dialect !== 'mysql' && dialect !== 'mariadb') return fn();
  const name = `etr:${crypto.createHash('sha256').update(String(studentId)).digest('hex').slice(0, 24)}`;
  const [rows] = await sequelize.query('SELECT GET_LOCK(:name, 10) AS got', { replacements: { name } });
  if (!rows || Number(rows[0] && rows[0].got) !== 1) {
    throw new RewardError(503, 'LOCK_TIMEOUT', '系統忙碌，請稍後再試。');
  }
  try {
    return await fn();
  } finally {
    await sequelize.query('SELECT RELEASE_LOCK(:name)', { replacements: { name } }).catch(() => {});
  }
}

function toDto(row, { admin = false } = {}) {
  const plain = row.get ? row.get({ plain: true }) : row;
  const dto = {
    id: plain.id,
    rewardType: plain.rewardType,
    source: plain.source,
    studentId: plain.studentId,
    studentName: plain.studentName,
    academicYear: plain.academicYear,
    semester: plain.semester,
    identityType: plain.identityType,
    departmentGrade: plain.departmentGrade,
    foreignLanguageMajor: plain.foreignLanguageMajor === true,
    departmentSubsidy: plain.departmentSubsidy === true,
    status: plain.status,
    amount: plain.amount,
    suggestedAmount: plain.suggestedAmount,
    rewardedSkills: plain.rewardedSkills,
    decisionNote: plain.decisionNote,
    testName: plain.testName,
    testScore: plain.testScore,
    coveredSkills: plain.coveredSkills,
    listeningScore: plain.listeningScore,
    readingScore: plain.readingScore,
    speakingScore: plain.speakingScore,
    writingScore: plain.writingScore,
    listeningCefr: plain.listeningCefr,
    readingCefr: plain.readingCefr,
    speakingCefr: plain.speakingCefr,
    writingCefr: plain.writingCefr,
    hasScoreFile: Boolean(plain.scoreFileStored),
    scoreFileOriginal: plain.scoreFileOriginal,
    submittedAt: plain.submittedAt,
    receivedAt: plain.receivedAt,
    reviewedAt: plain.reviewedAt,
    sentToCashierAt: plain.sentToCashierAt,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  };
  if (admin) {
    dto.adminNote = plain.adminNote;
    dto.importBatchId = plain.importBatchId;
    dto.reviewedByTeacherId = plain.reviewedByTeacherId;
  }
  return dto;
}

async function loadRecords(studentId) {
  return EnglishTestRewardRecord.findAll({
    where: { studentId },
    order: [['id', 'ASC']],
  });
}

function assertSemester(academicYear, semester) {
  if (!/^\d{3}$/.test(String(academicYear || ''))) {
    throw new RewardError(400, 'INVALID_SEMESTER', '學年度請填三碼學年，例如 113。');
  }
  if (!/^[12]$/.test(String(semester || ''))) {
    throw new RewardError(400, 'INVALID_SEMESTER', '學期請填 1 或 2。');
  }
}

function buildPayload(body, verdict, fileMeta) {
  const scores = scoresFromBody(body);
  if (Object.values(scores).some((score) => Number.isNaN(score))) {
    throw new RewardError(400, 'INVALID_SCORE', '分數請填 0 到 1000 的整數。');
  }
  const foreignLanguageMajor = asBool(body.foreignLanguageMajor);
  if (foreignLanguageMajor == null) {
    throw new RewardError(400, 'INVALID_FIELD', '請選擇是否為外文系。');
  }
  const identityType = clip(body.identityType, 20);
  if (identityType && !['regular', 'overseas', 'foreign'].includes(identityType)) {
    throw new RewardError(400, 'INVALID_FIELD', '身份別請選擇一般生、僑生或外籍生。');
  }
  return {
    foreignLanguageMajor,
    identityType,
    departmentGrade: clip(body.departmentGrade, 120),
    testName: clip(body.testName, 120),
    testScore: clip(body.testScore, 40),
    coveredSkills: clip(body.coveredSkills, 32),
    listeningScore: scores.listening,
    readingScore: scores.reading,
    speakingScore: scores.speaking,
    writingScore: scores.writing,
    listeningCefr: cefrOrNull(body.listeningCefr),
    readingCefr: cefrOrNull(body.readingCefr),
    speakingCefr: cefrOrNull(body.speakingCefr),
    writingCefr: cefrOrNull(body.writingCefr),
    rewardedSkills: verdict.rewardedSkills,
    suggestedAmount: verdict.suggestedAmount,
    decisionNote: verdict.notes.length ? verdict.notes.join(' ') : null,
    ...fileMeta,
  };
}

function assertGeneralFields(body) {
  if (!clip(body.testName, 120)) {
    throw new RewardError(400, 'INVALID_FIELD', '請填寫測驗名稱。');
  }
  if (!clip(body.testScore, 40)) {
    throw new RewardError(400, 'INVALID_FIELD', '請填寫測驗成績。');
  }
}

async function previewForStudent(account, body) {
  if (!isStudentPortalVisible()) {
    throw new RewardError(404, 'PORTAL_UNAVAILABLE', '這個功能尚未開放。');
  }
  if (!isApplicationWindowOpen()) {
    throw new RewardError(403, 'APPLICATION_WINDOW_CLOSED', '目前不在申請期間。每年 5 月 1 日至 5 月 31 日、10 月 1 日至 10 月 31 日開放申請。');
  }
  const term = semesterOf();
  if (!term.academicYear) {
    throw new RewardError(400, 'INVALID_SEMESTER', '目前日期對不到學年學期，請稍後再試。');
  }
  const existing = await loadRecords(account.studentId);
  const verdict = evaluateApplication({
    rewardType: body.rewardType,
    coveredSkills: body.coveredSkills,
    foreignLanguageMajor: asBool(body.foreignLanguageMajor) === true,
    scores: scoresFromBody(body),
    declareDepartmentSubsidy: asBool(body.declareDepartmentSubsidy) === true,
    records: existing.map((row) => row.get({ plain: true })),
  });
  return {
    ...verdict,
    academicYear: term.academicYear,
    semester: term.semester,
  };
}

async function createStudentApplication(account, body, file) {
  if (!isStudentPortalVisible()) {
    throw new RewardError(404, 'PORTAL_UNAVAILABLE', '這個功能尚未開放。');
  }
  if (!isApplicationWindowOpen()) {
    throw new RewardError(403, 'APPLICATION_WINDOW_CLOSED', '目前不在申請期間。每年 5 月 1 日至 5 月 31 日、10 月 1 日至 10 月 31 日開放申請。');
  }
  if (!file) {
    throw new RewardError(400, 'FILE_REQUIRED', '請上傳英檢成績單。');
  }
  const term = semesterOf();
  if (!term.academicYear) {
    throw new RewardError(400, 'INVALID_SEMESTER', '目前日期對不到學年學期，請稍後再試。');
  }
  if (body.rewardType === 'general') assertGeneralFields(body);
  return withStudentLock(account.studentId, async () => {
    const existing = await loadRecords(account.studentId);
    const verdict = evaluateApplication({
      rewardType: body.rewardType,
      coveredSkills: body.coveredSkills,
      foreignLanguageMajor: asBool(body.foreignLanguageMajor) === true,
      scores: scoresFromBody(body),
      declareDepartmentSubsidy: asBool(body.declareDepartmentSubsidy) === true,
      records: existing.map((row) => row.get({ plain: true })),
    });
    if (!verdict.allowed) {
      throw new RewardError(409, 'REWARD_NOT_ELIGIBLE', verdict.reasons[0] || '不符合申請條件。', {
        reasons: verdict.reasons,
        notes: verdict.notes,
      });
    }
    const now = new Date();
    const created = await EnglishTestRewardRecord.create({
      rewardType: body.rewardType,
      source: 'student',
      studentId: account.studentId,
      studentName: account.name,
      academicYear: term.academicYear,
      semester: term.semester,
      departmentSubsidy: false,
      status: 'submitted',
      submittedAt: now,
      ...buildPayload(body, verdict, {
        scoreFileStored: path.basename(file.filename),
        scoreFileOriginal: clip(safeNormalizeFilename(file.originalname), 255),
        scoreFileMime: clip(file.mimetype, 80),
      }),
      coveredSkills: body.rewardType === 'general' ? clip(body.coveredSkills, 32) : null,
    });
    return toDto(created, { admin: false });
  });
}

async function createAdminRecord(body, file, user, req) {
  const rewardType = clip(body.rewardType, 32);
  if (!['bestep', 'general', 'department_subsidy'].includes(rewardType)) {
    throw new RewardError(400, 'INVALID_FIELD', '請選擇培力英檢、一般英檢或系所補助。');
  }
  const studentId = clip(body.studentId, 20);
  const studentName = clip(body.studentName, 100);
  if (!studentId || !/^[A-Za-z0-9-]{4,20}$/.test(studentId)) {
    throw new RewardError(400, 'INVALID_FIELD', '請填寫正確的學號。');
  }
  if (!studentName) throw new RewardError(400, 'INVALID_FIELD', '請填寫姓名。');
  assertSemester(body.academicYear, body.semester);
  const status = clip(body.status, 32) || 'received';
  if (!['received', 'approved', 'rejected', 'sent_to_cashier'].includes(status)) {
    throw new RewardError(400, 'INVALID_STATUS', '紙本收件請從已收件、審查合格、不合格或已送出納開始。');
  }
  if (rewardType === 'general') assertGeneralFields(body);
  const amount = parseAmount(body.amount);
  if (Number.isNaN(amount)) throw new RewardError(400, 'INVALID_AMOUNT', '金額請填 1 到 100000 的整數。');
  if (['approved', 'sent_to_cashier'].includes(status) && rewardType !== 'department_subsidy' && amount == null) {
    throw new RewardError(400, 'AMOUNT_REQUIRED', '審查合格或已送出納要登錄獎勵金額。');
  }
  const decisionNote = clip(body.decisionNote, 500);
  if (status === 'rejected' && !decisionNote) {
    throw new RewardError(400, 'REASON_REQUIRED', '不合格請填寫原因，學生會看到這段說明。');
  }

  return withStudentLock(studentId, async () => {
    const existing = await loadRecords(studentId);
    const plain = existing.map((row) => row.get({ plain: true }));
    let verdict = {
      allowed: true,
      reasons: [],
      notes: [],
      suggestedAmount: null,
      rewardedSkills: rewardType === 'department_subsidy' ? null : (body.coveredSkills || null),
    };
    if (rewardType === 'department_subsidy') {
      verdict = { ...verdict, rewardedSkills: null };
    } else if (status !== 'rejected') {
      verdict = evaluateApplication({
        rewardType,
        coveredSkills: body.coveredSkills,
        foreignLanguageMajor: asBool(body.foreignLanguageMajor) === true,
        scores: scoresFromBody(body),
        declareDepartmentSubsidy: false,
        records: plain,
      });
      if (!verdict.allowed) {
        throw new RewardError(409, 'REWARD_NOT_ELIGIBLE', verdict.reasons[0] || '不符合申請條件。', {
          reasons: verdict.reasons,
        });
      }
    } else if (rewardType === 'bestep') {
      verdict.rewardedSkills = body.rewardedSkills || 'all_four';
    } else {
      verdict.rewardedSkills = body.coveredSkills || null;
    }
    const now = new Date();
    const created = await EnglishTestRewardRecord.create({
      rewardType,
      source: 'admin',
      studentId,
      studentName,
      academicYear: String(body.academicYear),
      semester: String(body.semester),
      departmentSubsidy: rewardType === 'department_subsidy',
      status,
      amount,
      adminNote: clip(body.adminNote, 500),
      submittedAt: now,
      receivedAt: status === 'received' || status === 'approved' || status === 'sent_to_cashier' ? now : null,
      reviewedAt: status === 'approved' || status === 'rejected' || status === 'sent_to_cashier' ? now : null,
      sentToCashierAt: status === 'sent_to_cashier' ? now : null,
      reviewedByTeacherId: user && user.id ? user.id : null,
      ...buildPayload(body, verdict, file ? {
        scoreFileStored: path.basename(file.filename),
        scoreFileOriginal: clip(safeNormalizeFilename(file.originalname), 255),
        scoreFileMime: clip(file.mimetype, 80),
      } : {}),
      coveredSkills: rewardType === 'general' ? clip(body.coveredSkills, 32) : null,
      decisionNote: decisionNote || (verdict.notes.length ? verdict.notes.join(' ') : null),
    });
    auditLogService.logAuditAsync({
      module: 'english_test_reward',
      action: 'create_english_test_reward',
      entityType: 'EnglishTestRewardRecord',
      entityId: created.id,
      targetSummary: `建立英語測驗獎勵紀錄 #${created.id}`,
      afterData: { rewardType, status, amount },
      req,
    });
    return toDto(created, { admin: true });
  });
}

function stampForStatus(status, now) {
  if (status === 'received') return { receivedAt: now };
  if (status === 'approved' || status === 'rejected') return { reviewedAt: now };
  if (status === 'sent_to_cashier') return { sentToCashierAt: now };
  return {};
}

async function updateRecord(id, patch, user, req) {
  const row = await EnglishTestRewardRecord.findByPk(id);
  if (!row) throw new RewardError(404, 'NOT_FOUND', '找不到這筆獎勵紀錄。');
  const nextStatus = patch.status ? String(patch.status) : row.status;
  if (patch.status && patch.status !== row.status) {
    const allowed = TRANSITIONS[row.status] || [];
    if (!allowed.includes(patch.status)) {
      throw new RewardError(409, 'INVALID_TRANSITION', '這個進度不能直接改到所選狀態。');
    }
  }
  if (row.status === 'sent_to_cashier' && patch.amount != null && Number(patch.amount) !== row.amount) {
    throw new RewardError(409, 'AMOUNT_LOCKED', '已送出納後不能改金額。');
  }
  let amount = row.amount;
  if (patch.amount != null && patch.amount !== '') {
    amount = parseAmount(patch.amount);
    if (Number.isNaN(amount)) throw new RewardError(400, 'INVALID_AMOUNT', '金額請填 1 到 100000 的整數。');
  }
  const decisionNote = patch.decisionNote != null ? clip(patch.decisionNote, 500) : row.decisionNote;
  if (['approved', 'sent_to_cashier'].includes(nextStatus) && row.rewardType !== 'department_subsidy' && amount == null) {
    throw new RewardError(400, 'AMOUNT_REQUIRED', '審查合格或已送出納要登錄獎勵金額。');
  }
  if (nextStatus === 'rejected' && !decisionNote) {
    throw new RewardError(400, 'REASON_REQUIRED', '不合格請填寫原因，學生會看到這段說明。');
  }
  const now = new Date();
  const stamps = patch.status && patch.status !== row.status ? stampForStatus(nextStatus, now) : {};
  await row.update({
    status: nextStatus,
    amount,
    decisionNote,
    adminNote: patch.adminNote != null ? clip(patch.adminNote, 500) : row.adminNote,
    reviewedByTeacherId: user && user.id ? user.id : row.reviewedByTeacherId,
    ...stamps,
  });
  auditLogService.logAuditAsync({
    module: 'english_test_reward',
    action: 'update_english_test_reward_status',
    entityType: 'EnglishTestRewardRecord',
    entityId: row.id,
    targetSummary: `更新英語測驗獎勵紀錄 #${row.id}`,
    afterData: { status: nextStatus, amount },
    req,
  });
  return toDto(row, { admin: true });
}

async function removeRecord(id, req) {
  const row = await EnglishTestRewardRecord.findByPk(id);
  if (!row) throw new RewardError(404, 'NOT_FOUND', '找不到這筆獎勵紀錄。');
  if (row.status === 'sent_to_cashier') {
    throw new RewardError(409, 'DELETE_LOCKED', '已送出納的紀錄不能刪除。');
  }
  const stored = row.scoreFileStored;
  await row.destroy();
  unlinkStored(stored);
  auditLogService.logAuditAsync({
    module: 'english_test_reward',
    action: 'delete_english_test_reward',
    entityType: 'EnglishTestRewardRecord',
    entityId: id,
    targetSummary: `刪除英語測驗獎勵紀錄 #${id}`,
    req,
  });
}

function searchable(value) {
  return String(value).replace(/[%_\\]/g, '').slice(0, 40);
}

async function listRecords({ admin, studentId, query }) {
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 20));
  const where = {};
  if (!admin) where.studentId = studentId;
  if (query.rewardType) where.rewardType = String(query.rewardType).slice(0, 32);
  if (query.status) where.status = String(query.status).slice(0, 32);
  if (query.academicYear) where.academicYear = String(query.academicYear).slice(0, 8);
  if (query.semester) where.semester = String(query.semester).slice(0, 2);
  const term = searchable(query.q || '');
  if (admin && term) {
    where[Op.or] = [
      { studentId: { [Op.like]: `${term}%` } },
      { studentName: { [Op.like]: `%${term}%` } },
    ];
  }
  const result = await EnglishTestRewardRecord.findAndCountAll({
    where,
    order: [['id', 'DESC']],
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  return {
    items: result.rows.map((row) => toDto(row, { admin })),
    page,
    pageSize,
    total: result.count,
  };
}

async function getRecord(id, { admin, studentId }) {
  const row = await EnglishTestRewardRecord.findByPk(id);
  if (!row) throw new RewardError(404, 'NOT_FOUND', '找不到這筆獎勵紀錄。');
  if (!admin && row.studentId !== studentId) {
    throw new RewardError(404, 'NOT_FOUND', '找不到這筆獎勵紀錄。');
  }
  return toDto(row, { admin });
}

async function openScoreFile(id, { admin, studentId }) {
  const row = await EnglishTestRewardRecord.findByPk(id);
  if (!row) throw new RewardError(404, 'NOT_FOUND', '找不到這筆獎勵紀錄。');
  if (!admin && row.studentId !== studentId) {
    throw new RewardError(404, 'NOT_FOUND', '找不到這筆獎勵紀錄。');
  }
  const full = resolveStoredFile(row.scoreFileStored);
  if (!full || !fs.existsSync(full)) {
    throw new RewardError(404, 'FILE_NOT_FOUND', '找不到成績單檔案。');
  }
  return {
    full,
    mime: row.scoreFileMime || 'application/octet-stream',
    downloadName: row.scoreFileOriginal || path.basename(full),
  };
}

function templateBuffer() {
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([TEMPLATE_HEADERS]);
  const notes = XLSX.utils.aoa_to_sheet(TEMPLATE_NOTES);
  XLSX.utils.book_append_sheet(book, sheet, '獎勵紀錄');
  XLSX.utils.book_append_sheet(book, notes, '欄位說明');
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
}

async function importWorkbook(buffer, req) {
  let book;
  try {
    book = XLSX.read(buffer, { type: 'buffer' });
  } catch (error) {
    throw new RewardError(400, 'INVALID_WORKBOOK', '無法讀取 Excel，請使用匯入範本。');
  }
  const sheet = book.Sheets[book.SheetNames[0]];
  if (!sheet) throw new RewardError(400, 'INVALID_WORKBOOK', 'Excel 沒有工作表。');
  const rawRows = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false });
  const normalized = normalizeRows(rawRows);
  if (!normalized.rows.length && !normalized.errors.length) {
    throw new RewardError(400, 'EMPTY_WORKBOOK', '沒有可匯入的資料列。');
  }
  const studentIds = [...new Set(normalized.rows.map((row) => row.studentId))];
  const existing = studentIds.length
    ? await EnglishTestRewardRecord.findAll({ where: { studentId: { [Op.in]: studentIds } } })
    : [];
  const existingByStudent = new Map();
  existing.forEach((row) => {
    const plain = row.get({ plain: true });
    const list = existingByStudent.get(plain.studentId) || [];
    list.push(plain);
    existingByStudent.set(plain.studentId, list);
  });
  const planned = planImport(normalized.rows, existingByStudent);
  const errors = normalized.errors.concat(planned.errors);
  if (errors.length) {
    throw new RewardError(400, 'IMPORT_REJECTED', '這份檔案沒有寫入。請修正下列列後整份重傳。', {
      errors: errors.sort((a, b) => a.row - b.row),
    });
  }
  const batchId = uuidv4();
  const now = new Date();
  await sequelize.transaction(async (transaction) => {
    for (const row of planned.planned) {
      await EnglishTestRewardRecord.create({
        rewardType: row.rewardType,
        source: 'import',
        studentId: row.studentId,
        studentName: row.studentName,
        academicYear: row.academicYear,
        semester: row.semester,
        identityType: row.identityType,
        departmentGrade: row.departmentGrade,
        foreignLanguageMajor: row.foreignLanguageMajor,
        departmentSubsidy: row.departmentSubsidy,
        status: row.status,
        amount: row.amount,
        rewardedSkills: row.rewardedSkills,
        coveredSkills: row.coveredSkills,
        decisionNote: row.decisionNote,
        testName: row.testName,
        testScore: row.testScore,
        listeningScore: row.listeningScore,
        readingScore: row.readingScore,
        speakingScore: row.speakingScore,
        writingScore: row.writingScore,
        importBatchId: batchId,
        submittedAt: now,
        receivedAt: row.status === 'received' || row.status === 'approved' || row.status === 'sent_to_cashier' ? now : null,
        reviewedAt: row.status === 'approved' || row.status === 'rejected' || row.status === 'sent_to_cashier' ? now : null,
        sentToCashierAt: row.status === 'sent_to_cashier' ? now : null,
      }, { transaction });
    }
  });
  auditLogService.logAuditAsync({
    module: 'english_test_reward',
    action: 'import_english_test_rewards',
    entityType: 'EnglishTestRewardRecord',
    entityId: batchId,
    targetSummary: `匯入英語測驗獎勵 ${planned.planned.length} 筆`,
    afterData: { count: planned.planned.length },
    req,
  });
  return { count: planned.planned.length, batchId };
}

module.exports = {
  RewardError,
  UPLOAD_DIR,
  ALLOWED_EXT,
  ensureUploadDir,
  storedFileName,
  unlinkStored,
  isStudentPortalVisible,
  isApplicationWindowOpen,
  semesterOf,
  previewForStudent,
  createStudentApplication,
  createAdminRecord,
  updateRecord,
  removeRecord,
  listRecords,
  getRecord,
  openScoreFile,
  templateBuffer,
  importWorkbook,
};
