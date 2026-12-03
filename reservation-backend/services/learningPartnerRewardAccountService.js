'use strict';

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

dayjs.extend(utc);
dayjs.extend(timezone);

const TZ = 'Asia/Taipei';
const ACCOUNT_TYPES = Object.freeze({
  POST_OFFICE: 'post_office',
  BANK: 'bank',
});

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

function buildFormLink(semester) {
  const base = String(process.env.FRONTEND_URL || 'http://emieears-siwan.nsysu.edu.tw').replace(/\/$/, '');
  const qs = semester ? `?semester=${encodeURIComponent(semester)}` : '';
  return `${base}/student/learning-partner/reward-account${qs}`;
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
  const base = {
    id: plain.id,
    semester: plain.semester,
    studentId: plain.studentId,
    studentName: plain.studentName,
    email: plain.email || null,
    teamId: plain.teamId,
    teamName: plain.teamName || null,
    rank: plain.rank,
    rewardAmount: plain.rewardAmount,
    deadlineAt: plain.deadlineAt,
    deadlineDisplay: formatDeadlineDisplay(plain.deadlineAt),
    notifiedAt: plain.notifiedAt,
    notificationBatchId: plain.notificationBatchId,
    householdAddress: plain.householdAddress || null,
    accountType: plain.accountType || null,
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
  return {
    id: plain.id,
    semester: plain.semester,
    studentId: plain.studentId,
    studentName: plain.studentName,
    teamId: plain.teamId,
    teamName: plain.teamName || null,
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
    submittedAt: plain.submittedAt,
    status: fillStatusOf(plain, now),
    locked,
    editable,
  };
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
      if (!studentId) continue;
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
      });
    }
  }
  return [...byStudent.values()].sort((a, b) => a.rank - b.rank || a.studentId.localeCompare(b.studentId));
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
  const recipients = await loadRankAwardRecipients(semesterKey);
  if (!recipients.length) {
    const err = new Error('目前沒有名次獎獲獎學生可寄送（請先計算名次，且獎勵金額大於 0）');
    err.status = 400;
    err.code = 'LP_REWARD_NO_WINNERS';
    throw err;
  }

  const batchId = randomUUID();
  const now = new Date();
  let queued = 0;
  let skippedNoEmail = 0;
  const records = [];

  for (const recipient of recipients) {
    const [row] = await LearningPartnerRewardAccount.findOrCreate({
      where: {
        semester: semesterKey,
        studentId: recipient.studentId,
      },
      defaults: {
        semester: semesterKey,
        studentId: recipient.studentId,
        studentName: recipient.studentName,
        email: recipient.email,
        teamId: recipient.teamId,
        teamName: recipient.teamName,
        rank: recipient.rank,
        rewardAmount: recipient.rewardAmount,
        deadlineAt,
        notificationBatchId: batchId,
        notifiedAt: null,
      },
    });

    await row.update({
      studentName: recipient.studentName,
      email: recipient.email || row.email,
      teamId: recipient.teamId,
      teamName: recipient.teamName,
      rank: recipient.rank,
      rewardAmount: recipient.rewardAmount,
      deadlineAt,
      notificationBatchId: batchId,
    });

    const email = String(row.email || recipient.email || '').trim();
    if (!email) {
      skippedNoEmail += 1;
      records.push(serializeAdminRow(row));
      continue;
    }

    const formLink = buildFormLink(semesterKey);
    await emailQueue.enqueue('learningPartnerRewardAccountNotice', {
      email,
      name: row.studentName,
      studentId: row.studentId,
      semester: semesterKey,
      rank: row.rank,
      teamName: row.teamName || `團體 #${row.teamId}`,
      rewardAmount: row.rewardAmount,
      deadlineDisplay: formatDeadlineDisplay(deadlineAt),
      formLink,
    }, {
      requestId,
      relatedEntityType: 'LearningPartnerRewardAccount',
      relatedEntityId: String(row.id),
    });

    await row.update({ notifiedAt: now });
    queued += 1;
    records.push(serializeAdminRow(row));
  }

  return {
    semester: semesterKey,
    batchId,
    deadlineAt,
    deadlineDisplay: formatDeadlineDisplay(deadlineAt),
    recipientCount: recipients.length,
    queued,
    skippedNoEmail,
    records,
  };
}

async function listRewardAccounts({ semester, status = 'all' } = {}) {
  const semesterKey = String(semester || '').trim();
  if (!semesterKey) {
    const err = new Error('學期為必填');
    err.status = 400;
    err.code = 'LP_REWARD_SEMESTER_REQUIRED';
    throw err;
  }

  const rows = await LearningPartnerRewardAccount.findAll({
    where: { semester: semesterKey },
    order: [['rank', 'ASC'], ['studentId', 'ASC']],
  });

  const now = new Date();
  let serialized = rows.map((row) => serializeAdminRow(row));
  if (status && status !== 'all') {
    serialized = serialized.filter((row) => row.status === status);
  }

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

  return { semester: semesterKey, summary, data: serialized };
}

function escapeCsvCell(value) {
  const s = value == null ? '' : String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

async function exportRewardAccountsCsv({ semester } = {}) {
  const { data } = await listRewardAccounts({ semester, status: 'all' });
  const rows = await LearningPartnerRewardAccount.findAll({
    where: { semester: String(semester || '').trim() },
    order: [['rank', 'ASC'], ['studentId', 'ASC']],
  });
  const fullById = new Map(rows.map((r) => [r.id, serializeAdminRow(r, { includeFullAccount: true })]));

  const header = [
    '學期', '名次', '獎勵金額', '學號', '姓名', 'Email', '隊伍ID', '隊伍名稱',
    '填寫狀態', '截止日', '已通知時間', '已提交時間', '戶籍地址', '帳戶類型',
    '郵局局號', '郵局帳號', '銀行名稱與代碼', '分行名稱與代碼', '銀行帳號',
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
      full.rank,
      full.rewardAmount,
      full.studentId,
      full.studentName,
      full.email || '',
      full.teamId,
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
  const rows = await LearningPartnerRewardAccount.findAll({
    where: { studentId: id },
    order: [['semester', 'DESC'], ['id', 'DESC']],
  });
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
    row = await LearningPartnerRewardAccount.findOne({ where });
  } else {
    row = await LearningPartnerRewardAccount.findOne({
      where: { studentId: sid },
      order: [['semester', 'DESC'], ['id', 'DESC']],
    });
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

module.exports = {
  ACCOUNT_TYPES,
  parseDeadlineEndOfDay,
  formatDeadlineDisplay,
  isPastDeadline,
  buildFormLink,
  fillStatusOf,
  loadRankAwardRecipients,
  notifyRankAwardWinners,
  listRewardAccounts,
  exportRewardAccountsCsv,
  listMyRewardAccounts,
  getMyRewardAccount,
  submitMyRewardAccount,
  serializeAdminRow,
  serializeStudentRow,
};
