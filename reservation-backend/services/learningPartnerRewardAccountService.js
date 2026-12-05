'use strict';

const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const dayjs = require('dayjs');
const utc = require('dayjs/plugin/utc');
const timezone = require('dayjs/plugin/timezone');
const { Op } = require('sequelize');
const {
  BestepTeamRanking,
  LearningPartnerTeam,
  LearningPartnerTeamMember,
  LearningPartnerRewardAccount,
} = require('../models');
const emailQueue = require('../utils/emailQueue');
const { sendEmailWithLog } = require('./emailLogService');
const {
  getTeamRanking,
  INDIVIDUAL_SPECIAL_REWARD,
} = require('./bestepRankingService');

dayjs.extend(utc);
dayjs.extend(timezone);

const TZ = 'Asia/Taipei';
const ACCOUNT_TYPES = Object.freeze({
  POST_OFFICE: 'post_office',
  BANK: 'bank',
});
const AWARD_TYPES = Object.freeze({
  RANK: 'rank',
  INDIVIDUAL_SPECIAL: 'individual_special',
});

const DEMO_STUDENT_ID = 'EMICENTER';
const DEMO_STUDENT_NAME = '全英語卓越教學中心';
const DEMO_EMAIL = 'emicenter@mail.nsysu.edu.tw';
const DEMO_TEAM_NAME = '測試用獲獎隊伍（DEMO）';

/** 私有目錄：不在 /uploads 靜態服務範圍內，只能經驗證 API 讀取。 */
const PASSBOOK_DIR = process.env.LP_REWARD_PASSBOOK_DIR
  || path.join(__dirname, '..', 'private-uploads', 'lp-reward-passbooks');
const PASSBOOK_EXT_BY_MIME = Object.freeze({
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
});
const PASSBOOK_FILE_PATTERN = /^[a-f0-9-]{36}\.(jpg|png|webp)$/;

function detectImageMime(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

function resolvePassbookPath(fileName) {
  const name = String(fileName || '');
  if (!PASSBOOK_FILE_PATTERN.test(name)) return null;
  return path.join(PASSBOOK_DIR, name);
}

async function removePassbookFile(fileName) {
  const target = resolvePassbookPath(fileName);
  if (!target) return;
  try {
    await fs.promises.unlink(target);
  } catch (err) {
    if (err && err.code !== 'ENOENT') {
      console.error('刪除存摺照片檔案失敗:', err.code || 'UNKNOWN');
    }
  }
}

function awardTypeLabel(awardType) {
  return awardType === AWARD_TYPES.INDIVIDUAL_SPECIAL ? '個人特別獎' : '名次獎';
}

function isDemoStudentId(studentId) {
  return String(studentId || '').trim().toUpperCase() === DEMO_STUDENT_ID;
}

function parseDeadlineEndOfDay(deadlineDate) {
  const raw = String(deadlineDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const err = new Error('截止日期格式須為 YYYY-MM-DD');
    err.status = 400;
    err.code = 'LP_REWARD_DEADLINE_INVALID';
    throw err;
  }
  const parsed = dayjs.tz(`${raw} 23:59:59`, 'YYYY-MM-DD HH:mm:ss', TZ);
  if (!parsed.isValid()) {
    const err = new Error('截止日期無效');
    err.status = 400;
    err.code = 'LP_REWARD_DEADLINE_INVALID';
    throw err;
  }
  return parsed.toDate();
}

function formatDeadlineDisplay(deadlineAt) {
  if (!deadlineAt) return '';
  const d = dayjs(deadlineAt).tz(TZ);
  if (!d.isValid()) return '';
  return `${d.month() + 1}月${d.date()}日`;
}

function isPastDeadline(deadlineAt, now = new Date()) {
  if (!deadlineAt) return true;
  return dayjs(now).tz(TZ).isAfter(dayjs(deadlineAt).tz(TZ));
}

function buildFormLink(semester, { id } = {}) {
  const base = String(process.env.FRONTEND_URL || 'http://emieears-siwan.nsysu.edu.tw').replace(/\/$/, '');
  const params = new URLSearchParams();
  if (id != null && String(id).trim() !== '') {
    params.set('id', String(id));
  } else if (semester) {
    params.set('semester', String(semester));
  }
  const qs = params.toString();
  return `${base}/student/learning-partner/reward-account${qs ? `?${qs}` : ''}`;
}

function fillStatusOf(row, now = new Date()) {
  if (row.submittedAt) return 'submitted';
  if (isPastDeadline(row.deadlineAt, now)) return 'locked';
  return 'pending';
}

function maskAccountTail(value) {
  const s = String(value || '').trim();
  if (!s) return '';
  if (s.length <= 4) return '****';
  return `****${s.slice(-4)}`;
}

function serializeAdminRow(row, { includeFullAccount = false } = {}) {
  const plain = typeof row.toJSON === 'function' ? row.toJSON() : { ...row };
  const status = fillStatusOf(plain);
  const awardType = plain.awardType || AWARD_TYPES.RANK;
  const base = {
    id: plain.id,
    semester: plain.semester,
    studentId: plain.studentId,
    studentName: plain.studentName,
    email: plain.email || null,
    teamId: plain.teamId,
    teamName: plain.teamName || null,
    awardType,
    awardTypeLabel: awardTypeLabel(awardType),
    isTest: Boolean(plain.isTest) || isDemoStudentId(plain.studentId),
    rank: plain.rank,
    rewardAmount: plain.rewardAmount,
    deadlineAt: plain.deadlineAt,
    deadlineDisplay: formatDeadlineDisplay(plain.deadlineAt),
    notifiedAt: plain.notifiedAt,
    notificationBatchId: plain.notificationBatchId,
    householdAddress: plain.householdAddress || null,
    accountType: plain.accountType || null,
    hasPassbookImage: Boolean(plain.passbookImageFile),
    passbookImageUploadedAt: plain.passbookImageUploadedAt || null,
    submittedAt: plain.submittedAt,
    status,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  };

  if (includeFullAccount) {
    return {
      ...base,
      postOfficeCode: plain.postOfficeCode || null,
      postAccountNumber: plain.postAccountNumber || null,
      bankNameAndCode: plain.bankNameAndCode || null,
      bankBranchNameAndCode: plain.bankBranchNameAndCode || null,
      bankAccountNumber: plain.bankAccountNumber || null,
    };
  }

  return {
    ...base,
    postOfficeCode: plain.postOfficeCode ? maskAccountTail(plain.postOfficeCode) : null,
    postAccountNumber: plain.postAccountNumber ? maskAccountTail(plain.postAccountNumber) : null,
    bankNameAndCode: plain.bankNameAndCode || null,
    bankBranchNameAndCode: plain.bankBranchNameAndCode || null,
    bankAccountNumber: plain.bankAccountNumber ? maskAccountTail(plain.bankAccountNumber) : null,
  };
}

function serializeStudentRow(row, now = new Date()) {
  const plain = typeof row.toJSON === 'function' ? row.toJSON() : { ...row };
  const locked = isPastDeadline(plain.deadlineAt, now) && !plain.submittedAt;
  const editable = !isPastDeadline(plain.deadlineAt, now);
  const awardType = plain.awardType || AWARD_TYPES.RANK;
  return {
    id: plain.id,
    semester: plain.semester,
    studentId: plain.studentId,
    studentName: plain.studentName,
    teamId: plain.teamId,
    teamName: plain.teamName || null,
    awardType,
    awardTypeLabel: awardTypeLabel(awardType),
    isTest: Boolean(plain.isTest) || isDemoStudentId(plain.studentId),
    rank: plain.rank,
    rewardAmount: plain.rewardAmount,
    deadlineAt: plain.deadlineAt,
    deadlineDisplay: formatDeadlineDisplay(plain.deadlineAt),
    notifiedAt: plain.notifiedAt,
    householdAddress: plain.householdAddress || '',
    accountType: plain.accountType || '',
    postOfficeCode: plain.postOfficeCode || '',
    postAccountNumber: plain.postAccountNumber || '',
    bankNameAndCode: plain.bankNameAndCode || '',
    bankBranchNameAndCode: plain.bankBranchNameAndCode || '',
    bankAccountNumber: plain.bankAccountNumber || '',
    hasPassbookImage: Boolean(plain.passbookImageFile),
    passbookImageUploadedAt: plain.passbookImageUploadedAt || null,
    submittedAt: plain.submittedAt,
    status: fillStatusOf(plain, now),
    locked,
    editable,
  };
}

function sortRewardAccountRows(rows) {
  return [...rows].sort((a, b) => {
    const typeA = a.awardType === AWARD_TYPES.INDIVIDUAL_SPECIAL ? 1 : 0;
    const typeB = b.awardType === AWARD_TYPES.INDIVIDUAL_SPECIAL ? 1 : 0;
    if (typeA !== typeB) return typeA - typeB;
    const rankA = a.rank == null ? Number.MAX_SAFE_INTEGER : Number(a.rank);
    const rankB = b.rank == null ? Number.MAX_SAFE_INTEGER : Number(b.rank);
    if (rankA !== rankB) return rankA - rankB;
    return String(a.studentId || '').localeCompare(String(b.studentId || ''));
  });
}

async function loadRankAwardRecipients(semester) {
  const rankings = await BestepTeamRanking.findAll({
    where: {
      semester,
      rewardAmount: { [Op.gt]: 0 },
    },
    include: [{
      model: LearningPartnerTeam,
      as: 'team',
      required: true,
      include: [{
        model: LearningPartnerTeamMember,
        as: 'members',
        where: {
          activeFlag: 1,
          approvalStatus: 'approved',
        },
        required: false,
      }],
    }],
    order: [['rank', 'ASC'], ['avgScore', 'DESC']],
  });

  const byStudent = new Map();
  for (const ranking of rankings) {
    const members = ranking.team?.members || [];
    for (const member of members) {
      const studentId = String(member.studentId || '').trim();
      if (!studentId || isDemoStudentId(studentId)) continue;
      const existing = byStudent.get(studentId);
      if (existing && existing.rank <= ranking.rank) continue;
      byStudent.set(studentId, {
        studentId,
        studentName: member.name,
        email: member.email || null,
        teamId: ranking.teamId,
        teamName: ranking.team?.teamName || null,
        rank: ranking.rank,
        rewardAmount: ranking.rewardAmount,
        awardType: AWARD_TYPES.RANK,
        isTest: false,
      });
    }
  }
  return [...byStudent.values()].sort((a, b) => a.rank - b.rank || a.studentId.localeCompare(b.studentId));
}

async function loadIndividualSpecialRecipients(semester) {
  const ranking = await getTeamRanking(semester);
  const winners = ranking?.individualAward?.winners || [];
  if (!winners.length) return [];

  const teamByStudent = new Map();
  for (const team of ranking.teams || []) {
    for (const member of team.members || []) {
      const studentId = String(member.studentId || '').trim();
      if (!studentId || teamByStudent.has(studentId)) continue;
      teamByStudent.set(studentId, {
        teamId: team.teamId || null,
        teamName: team.teamName || null,
        email: member.email || null,
        name: member.name || null,
      });
    }
  }

  const rewardAmount = ranking.individualAward?.rewardAmount || INDIVIDUAL_SPECIAL_REWARD;
  return winners
    .map((winner) => {
      const studentId = String(winner.studentId || '').trim();
      if (!studentId || isDemoStudentId(studentId)) return null;
      const meta = teamByStudent.get(studentId) || {};
      return {
        studentId,
        studentName: winner.name || meta.name || studentId,
        email: winner.email || meta.email || null,
        teamId: meta.teamId || null,
        teamName: meta.teamName || null,
        rank: null,
        rewardAmount,
        awardType: AWARD_TYPES.INDIVIDUAL_SPECIAL,
        isTest: false,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.studentId.localeCompare(b.studentId));
}

async function upsertAndNotifyRecipient({
  recipient,
  semesterKey,
  deadlineAt,
  batchId,
  now,
  requestId = null,
  resetSubmission = false,
}) {
  const awardType = recipient.awardType || AWARD_TYPES.RANK;
  const isTest = Boolean(recipient.isTest) || isDemoStudentId(recipient.studentId);
  const [row] = await LearningPartnerRewardAccount.findOrCreate({
    where: {
      semester: semesterKey,
      studentId: recipient.studentId,
      awardType,
    },
    defaults: {
      semester: semesterKey,
      studentId: recipient.studentId,
      studentName: recipient.studentName,
      email: recipient.email,
      teamId: recipient.teamId,
      teamName: recipient.teamName,
      awardType,
      isTest,
      rank: recipient.rank,
      rewardAmount: recipient.rewardAmount,
      deadlineAt,
      notificationBatchId: batchId,
      notifiedAt: null,
    },
  });

  const patch = {
    studentName: recipient.studentName,
    email: recipient.email || row.email,
    teamId: recipient.teamId,
    teamName: recipient.teamName,
    awardType,
    isTest,
    rank: recipient.rank,
    rewardAmount: recipient.rewardAmount,
    deadlineAt,
    notificationBatchId: batchId,
  };
  if (resetSubmission) {
    await removePassbookFile(row.passbookImageFile);
    Object.assign(patch, {
      passbookImageFile: null,
      passbookImageMime: null,
      passbookImageUploadedAt: null,
      householdAddress: null,
      accountType: null,
      postOfficeCode: null,
      postAccountNumber: null,
      bankNameAndCode: null,
      bankBranchNameAndCode: null,
      bankAccountNumber: null,
      submittedAt: null,
      notifiedAt: null,
    });
  }
  await row.update(patch);

  const email = String(row.email || recipient.email || '').trim();
  if (!email) {
    return { queued: false, skippedNoEmail: true, row };
  }

  const formLink = buildFormLink(semesterKey, { id: row.id });
  const templateKey = awardType === AWARD_TYPES.INDIVIDUAL_SPECIAL
    ? 'learningPartnerIndividualRewardAccountNotice'
    : 'learningPartnerRewardAccountNotice';

  const mailData = {
    email,
    name: row.studentName,
    studentId: row.studentId,
    semester: semesterKey,
    teamName: row.teamName || (row.teamId ? `團體 #${row.teamId}` : ''),
    rewardAmount: row.rewardAmount,
    deadlineDisplay: formatDeadlineDisplay(deadlineAt),
    formLink,
  };
  if (awardType === AWARD_TYPES.RANK) {
    mailData.rank = row.rank;
  }

  const mailMeta = {
    requestId,
    relatedEntityType: 'LearningPartnerRewardAccount',
    relatedEntityId: String(row.id),
  };
  // 測試 DEMO 採同步寄送，避免短生命週期腳本結束時佇列未送完。
  if (isTest) {
    await sendEmailWithLog(templateKey, mailData, mailMeta);
  } else {
    await emailQueue.enqueue(templateKey, mailData, mailMeta);
  }

  await row.update({ notifiedAt: now });
  return { queued: true, skippedNoEmail: false, row };
}

async function notifyRankAwardWinners({ semester, deadlineDate, requestId = null } = {}) {
  const semesterKey = String(semester || '').trim();
  if (!semesterKey) {
    const err = new Error('學期為必填');
    err.status = 400;
    err.code = 'LP_REWARD_SEMESTER_REQUIRED';
    throw err;
  }

  const deadlineAt = parseDeadlineEndOfDay(deadlineDate);
  const [rankRecipients, individualRecipients] = await Promise.all([
    loadRankAwardRecipients(semesterKey),
    loadIndividualSpecialRecipients(semesterKey),
  ]);
  const recipients = [...rankRecipients, ...individualRecipients];

  if (!recipients.length) {
    const err = new Error('目前沒有名次獎或個人特別獎獲獎學生可寄送（請先計算名次）');
    err.status = 400;
    err.code = 'LP_REWARD_NO_WINNERS';
    throw err;
  }

  const batchId = randomUUID();
  const now = new Date();
  let queued = 0;
  let skippedNoEmail = 0;
  let rankCount = 0;
  let individualCount = 0;
  const records = [];

  for (const recipient of recipients) {
    if (recipient.awardType === AWARD_TYPES.INDIVIDUAL_SPECIAL) individualCount += 1;
    else rankCount += 1;

    const result = await upsertAndNotifyRecipient({
      recipient,
      semesterKey,
      deadlineAt,
      batchId,
      now,
      requestId,
    });

    if (result.skippedNoEmail) skippedNoEmail += 1;
    if (result.queued) queued += 1;
    records.push(serializeAdminRow(result.row));
  }

  return {
    semester: semesterKey,
    batchId,
    deadlineAt,
    deadlineDisplay: formatDeadlineDisplay(deadlineAt),
    recipientCount: recipients.length,
    rankRecipientCount: rankCount,
    individualRecipientCount: individualCount,
    queued,
    skippedNoEmail,
    records,
  };
}

function summarizeRows(rows, now = new Date()) {
  const summary = {
    total: rows.length,
    submitted: 0,
    pending: 0,
    locked: 0,
  };
  rows.forEach((row) => {
    const s = fillStatusOf(row, now);
    if (s === 'submitted') summary.submitted += 1;
    else if (s === 'locked') summary.locked += 1;
    else summary.pending += 1;
  });
  return summary;
}

async function listRewardAccounts({ semester, status = 'all' } = {}) {
  const semesterKey = String(semester || '').trim();
  if (!semesterKey) {
    const err = new Error('學期為必填');
    err.status = 400;
    err.code = 'LP_REWARD_SEMESTER_REQUIRED';
    throw err;
  }

  const allRows = sortRewardAccountRows(await LearningPartnerRewardAccount.findAll({
    where: { semester: semesterKey },
  }));
  const formalRows = allRows.filter((row) => !row.isTest && !isDemoStudentId(row.studentId));
  const testRows = allRows.filter((row) => row.isTest || isDemoStudentId(row.studentId));

  const now = new Date();
  let data = formalRows.map((row) => serializeAdminRow(row));
  let testData = testRows.map((row) => serializeAdminRow(row));
  if (status && status !== 'all') {
    data = data.filter((row) => row.status === status);
    testData = testData.filter((row) => row.status === status);
  }

  return {
    semester: semesterKey,
    summary: summarizeRows(formalRows, now),
    testSummary: summarizeRows(testRows, now),
    data,
    testData,
  };
}

function escapeCsvCell(value) {
  const s = value == null ? '' : String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

async function exportRewardAccountsCsv({ semester } = {}) {
  const { data } = await listRewardAccounts({ semester, status: 'all' });
  const rows = sortRewardAccountRows(await LearningPartnerRewardAccount.findAll({
    where: {
      semester: String(semester || '').trim(),
      isTest: false,
      studentId: { [Op.ne]: DEMO_STUDENT_ID },
    },
  }));
  const fullById = new Map(rows.map((r) => [r.id, serializeAdminRow(r, { includeFullAccount: true })]));

  const header = [
    '學期', '獎項類型', '名次', '獎勵金額', '學號', '姓名', 'Email', '隊伍ID', '隊伍名稱',
    '填寫狀態', '截止日', '已通知時間', '已提交時間', '戶籍地址', '帳戶類型',
    '郵局局號', '郵局帳號', '銀行名稱與代碼', '分行名稱與代碼', '銀行帳號', '已上傳存摺照片',
  ];

  const lines = [header.join(',')];
  data.forEach((item) => {
    const full = fullById.get(item.id) || item;
    const accountTypeLabel = full.accountType === ACCOUNT_TYPES.POST_OFFICE
      ? '郵局'
      : (full.accountType === ACCOUNT_TYPES.BANK ? '銀行' : '');
    const statusLabel = full.status === 'submitted'
      ? '已填寫'
      : (full.status === 'locked' ? '逾期未填' : '待填寫');
    lines.push([
      full.semester,
      full.awardTypeLabel || awardTypeLabel(full.awardType),
      full.awardType === AWARD_TYPES.INDIVIDUAL_SPECIAL ? '' : (full.rank ?? ''),
      full.rewardAmount,
      full.studentId,
      full.studentName,
      full.email || '',
      full.teamId ?? '',
      full.teamName || '',
      statusLabel,
      full.deadlineDisplay,
      full.notifiedAt ? dayjs(full.notifiedAt).tz(TZ).format('YYYY-MM-DD HH:mm:ss') : '',
      full.submittedAt ? dayjs(full.submittedAt).tz(TZ).format('YYYY-MM-DD HH:mm:ss') : '',
      full.householdAddress || '',
      accountTypeLabel,
      full.postOfficeCode || '',
      full.postAccountNumber || '',
      full.bankNameAndCode || '',
      full.bankBranchNameAndCode || '',
      full.bankAccountNumber || '',
      full.hasPassbookImage ? '是' : '否',
    ].map(escapeCsvCell).join(','));
  });

  return {
    fileName: `learning-partner-reward-accounts-${String(semester).trim()}.csv`,
    csv: `\uFEFF${lines.join('\n')}`,
    rowCount: data.length,
  };
}

async function listMyRewardAccounts(studentId) {
  const id = String(studentId || '').trim();
  const rows = sortRewardAccountRows(await LearningPartnerRewardAccount.findAll({
    where: { studentId: id },
  }));
  return rows.map((row) => serializeStudentRow(row));
}

async function getMyRewardAccount({ studentId, semester = null, id = null } = {}) {
  const sid = String(studentId || '').trim();
  const where = { studentId: sid };
  if (id != null && String(id).trim() !== '') {
    where.id = Number(id);
  } else if (semester) {
    where.semester = String(semester).trim();
  }

  let row = null;
  if (where.id) {
    row = await LearningPartnerRewardAccount.findOne({ where });
  } else if (where.semester) {
    const rows = sortRewardAccountRows(await LearningPartnerRewardAccount.findAll({ where }));
    row = rows.find((item) => fillStatusOf(item) === 'pending')
      || rows.find((item) => fillStatusOf(item) === 'submitted')
      || rows[0]
      || null;
  } else {
    const rows = sortRewardAccountRows(await LearningPartnerRewardAccount.findAll({
      where: { studentId: sid },
    }));
    row = rows.find((item) => fillStatusOf(item) === 'pending')
      || rows.find((item) => fillStatusOf(item) === 'submitted')
      || rows[0]
      || null;
  }

  if (!row) {
    const err = new Error('找不到您的獲獎帳戶填寫資料');
    err.status = 404;
    err.code = 'LP_REWARD_NOT_FOUND';
    throw err;
  }
  return serializeStudentRow(row);
}

function normalizeText(value, maxLen) {
  const s = String(value || '').trim().replace(/\s+/g, ' ');
  if (!s) return '';
  return s.slice(0, maxLen);
}

async function submitMyRewardAccount({ studentId, id, payload } = {}) {
  const sid = String(studentId || '').trim();
  const row = await LearningPartnerRewardAccount.findOne({
    where: { id: Number(id), studentId: sid },
  });
  if (!row) {
    const err = new Error('找不到您的獲獎帳戶填寫資料');
    err.status = 404;
    err.code = 'LP_REWARD_NOT_FOUND';
    throw err;
  }

  if (isPastDeadline(row.deadlineAt)) {
    const err = new Error('已超過填寫期限，表單已上鎖');
    err.status = 409;
    err.code = 'LP_REWARD_LOCKED';
    throw err;
  }

  const householdAddress = normalizeText(payload?.householdAddress, 255);
  const accountType = String(payload?.accountType || '').trim();
  if (!householdAddress) {
    const err = new Error('請填寫戶籍地址');
    err.status = 400;
    err.code = 'LP_REWARD_ADDRESS_REQUIRED';
    throw err;
  }
  if (accountType !== ACCOUNT_TYPES.POST_OFFICE && accountType !== ACCOUNT_TYPES.BANK) {
    const err = new Error('請擇一填寫郵局或銀行帳戶');
    err.status = 400;
    err.code = 'LP_REWARD_ACCOUNT_TYPE_REQUIRED';
    throw err;
  }

  const updates = {
    householdAddress,
    accountType,
    submittedAt: new Date(),
  };

  if (accountType === ACCOUNT_TYPES.POST_OFFICE) {
    const postOfficeCode = normalizeText(payload?.postOfficeCode, 30);
    const postAccountNumber = normalizeText(payload?.postAccountNumber, 50);
    if (!postOfficeCode || !postAccountNumber) {
      const err = new Error('請填寫郵局局號與帳號');
      err.status = 400;
      err.code = 'LP_REWARD_POST_REQUIRED';
      throw err;
    }
    updates.postOfficeCode = postOfficeCode;
    updates.postAccountNumber = postAccountNumber;
    updates.bankNameAndCode = null;
    updates.bankBranchNameAndCode = null;
    updates.bankAccountNumber = null;
  } else {
    const bankNameAndCode = normalizeText(payload?.bankNameAndCode, 120);
    const bankBranchNameAndCode = normalizeText(payload?.bankBranchNameAndCode, 120);
    const bankAccountNumber = normalizeText(payload?.bankAccountNumber, 50);
    if (!bankNameAndCode || !bankBranchNameAndCode || !bankAccountNumber) {
      const err = new Error('請填寫銀行名稱與代碼、分行名稱與代碼、帳號');
      err.status = 400;
      err.code = 'LP_REWARD_BANK_REQUIRED';
      throw err;
    }
    updates.bankNameAndCode = bankNameAndCode;
    updates.bankBranchNameAndCode = bankBranchNameAndCode;
    updates.bankAccountNumber = bankAccountNumber;
    updates.postOfficeCode = null;
    updates.postAccountNumber = null;
  }

  await row.update(updates);
  return serializeStudentRow(row);
}

async function findMyEditableRowOrThrow(studentId, id) {
  const sid = String(studentId || '').trim();
  const numericId = Number(id);
  const row = Number.isInteger(numericId)
    ? await LearningPartnerRewardAccount.findOne({ where: { id: numericId, studentId: sid } })
    : null;
  if (!row) {
    const err = new Error('找不到您的獲獎帳戶填寫資料');
    err.status = 404;
    err.code = 'LP_REWARD_NOT_FOUND';
    throw err;
  }
  if (isPastDeadline(row.deadlineAt)) {
    const err = new Error('已超過填寫期限，表單已上鎖');
    err.status = 409;
    err.code = 'LP_REWARD_LOCKED';
    throw err;
  }
  return row;
}

async function uploadMyPassbookImage({ studentId, id, file } = {}) {
  const row = await findMyEditableRowOrThrow(studentId, id);

  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    const err = new Error('請選擇存摺照片檔案');
    err.status = 400;
    err.code = 'LP_REWARD_PASSBOOK_REQUIRED';
    throw err;
  }
  const detectedMime = detectImageMime(file.buffer);
  if (!detectedMime) {
    const err = new Error('檔案內容不是有效的 JPG / PNG / WebP 圖片');
    err.status = 400;
    err.code = 'LP_REWARD_PASSBOOK_INVALID';
    throw err;
  }

  const fileName = `${randomUUID()}.${PASSBOOK_EXT_BY_MIME[detectedMime]}`;
  await fs.promises.mkdir(PASSBOOK_DIR, { recursive: true });
  await fs.promises.writeFile(path.join(PASSBOOK_DIR, fileName), file.buffer, { flag: 'wx' });

  const previousFile = row.passbookImageFile;
  try {
    await row.update({
      passbookImageFile: fileName,
      passbookImageMime: detectedMime,
      passbookImageUploadedAt: new Date(),
    });
  } catch (error) {
    await removePassbookFile(fileName);
    throw error;
  }
  if (previousFile && previousFile !== fileName) await removePassbookFile(previousFile);
  return serializeStudentRow(row);
}

async function deleteMyPassbookImage({ studentId, id } = {}) {
  const row = await findMyEditableRowOrThrow(studentId, id);
  const previousFile = row.passbookImageFile;
  await row.update({
    passbookImageFile: null,
    passbookImageMime: null,
    passbookImageUploadedAt: null,
  });
  await removePassbookFile(previousFile);
  return serializeStudentRow(row);
}

async function resolvePassbookImageForRow(row) {
  const target = row ? resolvePassbookPath(row.passbookImageFile) : null;
  if (!target) {
    const err = new Error('尚未上傳存摺照片');
    err.status = 404;
    err.code = 'LP_REWARD_PASSBOOK_NOT_FOUND';
    throw err;
  }
  try {
    await fs.promises.access(target, fs.constants.R_OK);
  } catch (_) {
    const err = new Error('存摺照片檔案不存在');
    err.status = 404;
    err.code = 'LP_REWARD_PASSBOOK_NOT_FOUND';
    throw err;
  }
  return { filePath: target, mime: row.passbookImageMime || 'application/octet-stream' };
}

async function getMyPassbookImage({ studentId, id } = {}) {
  const sid = String(studentId || '').trim();
  const numericId = Number(id);
  const row = Number.isInteger(numericId)
    ? await LearningPartnerRewardAccount.findOne({ where: { id: numericId, studentId: sid } })
    : null;
  if (!row) {
    const err = new Error('找不到您的獲獎帳戶填寫資料');
    err.status = 404;
    err.code = 'LP_REWARD_NOT_FOUND';
    throw err;
  }
  return resolvePassbookImageForRow(row);
}

async function getAdminPassbookImage({ id } = {}) {
  const numericId = Number(id);
  const row = Number.isInteger(numericId)
    ? await LearningPartnerRewardAccount.findOne({ where: { id: numericId } })
    : null;
  if (!row) {
    const err = new Error('找不到獲獎帳戶資料');
    err.status = 404;
    err.code = 'LP_REWARD_NOT_FOUND';
    throw err;
  }
  const image = await resolvePassbookImageForRow(row);
  return { ...image, studentId: row.studentId, semester: row.semester };
}

async function notifyEmicenterDualAwardDemo({
  semester,
  deadlineDate = null,
  requestId = null,
} = {}) {
  const semesterKey = String(semester || '').trim();
  if (!semesterKey) {
    const err = new Error('學期為必填');
    err.status = 400;
    err.code = 'LP_REWARD_SEMESTER_REQUIRED';
    throw err;
  }

  const deadline = deadlineDate
    || dayjs().tz(TZ).add(14, 'day').format('YYYY-MM-DD');
  const deadlineAt = parseDeadlineEndOfDay(deadline);
  const batchId = `test-demo-${randomUUID()}`;
  const now = new Date();

  let teamId = null;
  const existing = await LearningPartnerRewardAccount.findOne({
    where: {
      semester: semesterKey,
      studentId: DEMO_STUDENT_ID,
    },
    order: [['id', 'ASC']],
  });
  if (existing?.teamId) {
    teamId = existing.teamId;
  } else {
    const anyTeam = await LearningPartnerTeam.findOne({
      where: { activeFlag: 1 },
      order: [['id', 'ASC']],
    });
    teamId = anyTeam?.id || null;
  }

  const recipients = [
    {
      studentId: DEMO_STUDENT_ID,
      studentName: DEMO_STUDENT_NAME,
      email: DEMO_EMAIL,
      teamId,
      teamName: DEMO_TEAM_NAME,
      rank: 1,
      rewardAmount: 5000,
      awardType: AWARD_TYPES.RANK,
      isTest: true,
    },
    {
      studentId: DEMO_STUDENT_ID,
      studentName: DEMO_STUDENT_NAME,
      email: DEMO_EMAIL,
      teamId,
      teamName: DEMO_TEAM_NAME,
      rank: null,
      rewardAmount: INDIVIDUAL_SPECIAL_REWARD,
      awardType: AWARD_TYPES.INDIVIDUAL_SPECIAL,
      isTest: true,
    },
  ];

  let queued = 0;
  let skippedNoEmail = 0;
  const records = [];

  for (const recipient of recipients) {
    const result = await upsertAndNotifyRecipient({
      recipient,
      semesterKey,
      deadlineAt,
      batchId,
      now,
      requestId,
      resetSubmission: true,
    });
    if (result.skippedNoEmail) skippedNoEmail += 1;
    if (result.queued) queued += 1;
    records.push(serializeAdminRow(result.row));
  }

  return {
    semester: semesterKey,
    batchId,
    deadlineAt,
    deadlineDisplay: formatDeadlineDisplay(deadlineAt),
    recipientCount: recipients.length,
    rankRecipientCount: 1,
    individualRecipientCount: 1,
    queued,
    skippedNoEmail,
    isTest: true,
    demoStudentId: DEMO_STUDENT_ID,
    demoEmail: DEMO_EMAIL,
    records,
  };
}

module.exports = {
  ACCOUNT_TYPES,
  AWARD_TYPES,
  DEMO_STUDENT_ID,
  DEMO_EMAIL,
  awardTypeLabel,
  parseDeadlineEndOfDay,
  formatDeadlineDisplay,
  isPastDeadline,
  buildFormLink,
  fillStatusOf,
  loadRankAwardRecipients,
  loadIndividualSpecialRecipients,
  notifyRankAwardWinners,
  notifyEmicenterDualAwardDemo,
  listRewardAccounts,
  exportRewardAccountsCsv,
  listMyRewardAccounts,
  getMyRewardAccount,
  submitMyRewardAccount,
  uploadMyPassbookImage,
  deleteMyPassbookImage,
  getMyPassbookImage,
  getAdminPassbookImage,
  detectImageMime,
  serializeAdminRow,
  serializeStudentRow,
};
