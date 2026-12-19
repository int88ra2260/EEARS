'use strict';

const fs = require('fs');
const path = require('path');
const { Op } = require('sequelize');
const { v4: uuidv4 } = require('uuid');
const {
  sequelize,
  EtEnrollmentSnapshot,
  EtExamAttempt,
  EtExamAttemptSkillScore,
  BestepExamScore,
  ExamAttempt,
  ExamAttemptSkillScore,
  Student,
  StudentAccount,
  Teacher,
  ProficiencySurvey,
  ProficiencySurveyMember,
  ProficiencySurveySubmission,
  ProficiencySurveyFile,
  ProficiencySurveyDepartment,
  ProficiencySurveyAudit,
} = require('../../models');
const { safeNormalizeFilename } = require('../learningJourney/utils/safeNormalizeFilename');
const { getCurrentSemester } = require('../../utils/semesterConstants');
const { sendRawMail } = require('../../config/email');
const {
  EXAM_TYPES,
  ROSTER_RULE,
  collectPresentSkills,
  compactName,
  examTypeOf,
  isAutoCandidate,
  isDomesticSurveyStudent,
  matchesSurveyCohort,
  matchDepartment,
  surveyGrade,
  todayTaipei,
} = require('./eligibility');
const { buildExternalExamDedupeKey } = require('../learningJourney/utils/dedupeKeyBuilder');
const { annotateExam, decideIngest, examScopeOf, mapIncomingExam } = require('./ingestExam');

const UPLOAD_DIR = path.resolve(__dirname, '../../private/proficiency-surveys');
const ALLOWED_EXT = new Set(['.pdf', '.jpg', '.jpeg', '.png']);
const ALLOWED_MIME = new Set(['application/pdf', 'image/jpeg', 'image/png']);
const MAX_FILES = 3;
const SUBMITTED = new Set(['pending_review', 'returned', 'dept_confirmed', 'confirmed_score', 'confirmed_none', 'ingest_failed']);
const CONFIRMED = new Set(['dept_confirmed', 'confirmed_score', 'confirmed_none']);
const LOCKED = new Set(['dept_confirmed', 'confirmed_score', 'confirmed_none', 'ingest_failed']);
const CLOSE_BLOCKING = ['pending_review', 'returned', 'dept_confirmed', 'ingest_failed'];
const STALE_MESSAGE = '這筆資料剛被更新，請重新整理後再操作';

class SurveyError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function fail(status, code, message) {
  return new SurveyError(status, code, message);
}

function actorName(user) {
  return String(user?.username || user?.name || user?.id || '').slice(0, 50);
}

function appBase() {
  return String(process.env.FRONTEND_URL || 'http://emieears-siwan.nsysu.edu.tw').replace(/\/$/, '');
}

function chunk(items, size = 800) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function activeWhere(surveyId) {
  return { surveyId, removedAt: null };
}

async function audit(surveyId, action, actor, extra = {}) {
  await ProficiencySurveyAudit.create({
    surveyId,
    action,
    studentId: extra.studentId || null,
    actor: actorName(actor),
    detail: extra.detail || null,
  });
}

async function actorUsername(user) {
  if (user?.id) {
    const teacher = await Teacher.findByPk(user.id, { attributes: ['username'] });
    if (teacher?.username) return String(teacher.username).trim().toUpperCase();
  }
  return String(user?.username || '').trim().toUpperCase();
}

async function departmentScope(access) {
  if (access.manage) return null;
  const username = await actorUsername(access.user);
  const rows = await ProficiencySurveyDepartment.findAll();
  const mine = username
    ? rows.filter((row) => String(row.reviewerUsername || '').trim().toUpperCase() === username)
    : [];
  if (!mine.length) {
    throw fail(403, 'NO_DEPARTMENT', '這個帳號還沒綁到系所。請中心在系所承辦人填與登入帳號相同的員工編號或本地帳號。');
  }
  return mine;
}

function reviewStillOpen(survey, today = todayTaipei()) {
  return today <= survey.reviewEnd;
}

function isStudentLockedStatus(status) {
  return LOCKED.has(status);
}

function isCenterConfirmed(member) {
  return Boolean(member?.confirmedByCenter)
    && (CONFIRMED.has(member.status) || member.status === 'ingest_failed');
}

function revisionMatches(current, expected) {
  if (expected === '' || expected == null) return false;
  const parsed = Number(expected);
  return Number.isInteger(parsed) && parsed === Number(current || 0);
}

function assertRevision(member, expectedRevision) {
  if (!revisionMatches(member.revision, expectedRevision)) {
    throw fail(409, 'STALE', STALE_MESSAGE);
  }
}

function assertStudentCanEdit(member, survey, today, { submitting }) {
  if (isStudentLockedStatus(member.status)) {
    throw fail(409, 'LOCKED', '系所已確認，不能再修改');
  }
  if (survey.studentStart && today < survey.studentStart) {
    throw fail(409, 'NOT_OPEN', '還沒到填報開始日');
  }
  if (submitting && member.status === 'not_submitted' && today > survey.studentEnd) {
    throw fail(409, 'DEADLINE', '已過填報截止日，這筆維持未填報');
  }
  if ((member.status === 'returned' || member.status === 'pending_review') && !reviewStillOpen(survey, today)) {
    throw fail(409, 'DEADLINE', member.status === 'returned' && submitting
      ? '已過系所審核截止日，不能再送補正'
      : '已過系所審核截止日，不能再修改');
  }
}

async function lockMemberById(memberId, transaction) {
  const member = await ProficiencySurveyMember.findByPk(memberId, {
    transaction,
    lock: transaction.LOCK.UPDATE,
  });
  if (!member || member.removedAt) throw fail(404, 'NOT_FOUND', '找不到這位學生');
  return member;
}

async function lockLatestSubmission(memberId, transaction) {
  return ProficiencySurveySubmission.findOne({
    where: { memberId },
    order: [['id', 'DESC']],
    transaction,
    lock: transaction.LOCK.UPDATE,
  });
}

async function bumpRevision(member, patch, transaction) {
  await member.update({
    ...patch,
    revision: Number(member.revision || 0) + 1,
  }, { transaction });
}

function inScope(member, scope) {
  if (!scope) return true;
  return scope.some((row) => (
    (member.departmentCode && row.code === member.departmentCode)
    || compactName(row.name) === compactName(member.departmentName)
  ));
}

async function loadSurvey(id) {
  const survey = await ProficiencySurvey.findByPk(id);
  if (!survey) throw fail(404, 'NOT_FOUND', '找不到這期調查');
  return survey;
}

async function requireManage(access) {
  if (!access.manage) throw fail(403, 'FORBIDDEN', '只有中心可以做這項操作');
}

function dateOrder(start, end, reviewEnd) {
  if (!start || !end || !reviewEnd) throw fail(400, 'DATE_REQUIRED', '請填學生開始日、學生截止日與系所審核截止日');
  if (start > end) throw fail(400, 'DATE_ORDER', '學生開始日要早於截止日');
  if (end > reviewEnd) throw fail(400, 'DATE_ORDER', '系所審核截止日要在學生截止日之後');
}

async function listSurveys(access) {
  const where = access.manage ? {} : { status: { [Op.in]: ['published', 'closed'] } };
  if (!access.manage) await departmentScope(access);
  const rows = await ProficiencySurvey.findAll({ where, order: [['id', 'DESC']] });
  return {
    items: rows.map(presentSurvey),
    examTypes: EXAM_TYPES,
    rosterRule: ROSTER_RULE,
    suggestedSemester: getCurrentSemester() || '',
  };
}

function presentSurvey(survey) {
  const row = survey.get ? survey.get({ plain: true }) : survey;
  return row;
}

async function createSurvey(access, body) {
  await requireManage(access);
  const semesterId = String(body.semesterId || getCurrentSemester() || '').trim();
  const name = String(body.name || '').trim() || `${semesterId} 英語能力調查`;
  dateOrder(body.studentStart, body.studentEnd, body.reviewEnd);
  if (!semesterId) throw fail(400, 'SEMESTER_REQUIRED', '請選擇調查學期');
  const existing = await ProficiencySurvey.findOne({
    where: { semesterId, status: { [Op.in]: ['draft', 'published'] } },
  });
  if (existing) throw fail(409, 'SEMESTER_EXISTS', '這個學期已有草稿或進行中的調查');
  const survey = await ProficiencySurvey.create({
    semesterId,
    name: name.slice(0, 120),
    studentStart: body.studentStart,
    studentEnd: body.studentEnd,
    reviewEnd: body.reviewEnd,
    notifyDepartments: body.notifyDepartments !== false,
    status: 'draft',
    rosterRule: ROSTER_RULE,
    createdBy: actorName(access.user),
  });
  return presentSurvey(survey);
}

async function updateDraft(access, id, body) {
  await requireManage(access);
  const survey = await loadSurvey(id);
  if (survey.status !== 'draft') throw fail(409, 'NOT_DRAFT', '已發布的調查不能改期程');
  const next = {
    studentStart: body.studentStart || survey.studentStart,
    studentEnd: body.studentEnd || survey.studentEnd,
    reviewEnd: body.reviewEnd || survey.reviewEnd,
  };
  dateOrder(next.studentStart, next.studentEnd, next.reviewEnd);
  if (body.name) next.name = String(body.name).trim().slice(0, 120);
  if (body.notifyDepartments != null) next.notifyDepartments = !!body.notifyDepartments;
  await survey.update(next);
  return presentSurvey(survey);
}

async function skillSetsFor(studentIds) {
  const sets = new Map();
  const add = (studentId, rows, cefrField) => {
    const id = String(studentId || '').trim().toUpperCase();
    if (!id) return;
    const present = sets.get(id) || new Set();
    for (const skill of collectPresentSkills((rows || []).map((row) => ({
      skill: row.skill,
      rawScore: row.rawScore,
      cefr: row[cefrField],
    })))) {
      present.add(skill);
    }
    sets.set(id, present);
  };
  for (const ids of chunk(studentIds)) {
    const et = await EtExamAttempt.findAll({
      where: { studentId: { [Op.in]: ids }, status: 'valid' },
      include: [{ model: EtExamAttemptSkillScore, as: 'skillScores', required: false }],
    });
    for (const attempt of et) add(attempt.studentId, attempt.skillScores, 'cefr');
    const canonical = await ExamAttempt.findAll({
      where: { studentId: { [Op.in]: ids }, status: 'valid' },
      include: [{ model: ExamAttemptSkillScore, as: 'skillScores', required: false }],
    });
    for (const attempt of canonical) add(attempt.studentId, attempt.skillScores, 'cefrLevel');
    const bestep = await BestepExamScore.findAll({
      where: { studentId: { [Op.in]: ids } },
      attributes: [
        'studentId',
        'listeningScore', 'readingScore', 'speakingScore', 'writingScore',
        'listeningLevel', 'readingLevel', 'speakingLevel', 'writingLevel',
      ],
    });
    for (const row of bestep) {
      add(row.studentId, [
        { skill: 'listening', rawScore: row.listeningScore, cefr: row.listeningLevel },
        { skill: 'reading', rawScore: row.readingScore, cefr: row.readingLevel },
        { skill: 'speaking', rawScore: row.speakingScore, cefr: row.speakingLevel },
        { skill: 'writing', rawScore: row.writingScore, cefr: row.writingLevel },
      ], 'cefr');
    }
  }
  return sets;
}

async function buildAutoRoster(semesterId) {
  const snaps = await EtEnrollmentSnapshot.findAll({
    where: { semesterId, isActive: true },
    attributes: ['studentId', 'grade', 'department', 'college', 'isDomestic'],
  });
  const seen = new Set();
  const roster = [];
  for (const snap of snaps) {
    const studentId = String(snap.studentId || '').trim().toUpperCase();
    if (!studentId || seen.has(studentId) || !matchesSurveyCohort(semesterId, studentId)) continue;
    if (!isDomesticSurveyStudent(snap.isDomestic)) continue;
    seen.add(studentId);
    roster.push({
      studentId,
      gradeRaw: snap.grade,
      departmentName: snap.department || '',
      college: snap.college || null,
    });
  }
  if (!roster.length) {
    throw fail(409, 'NO_ROSTER', '這個學期還沒有在學名冊。請先在學習歷程匯入學期在學名冊。');
  }
  const ids = roster.map((row) => row.studentId);
  const [students, accounts, departments, skills] = await Promise.all([
    loadByIds(Student, ids, ['studentId', 'nameZh', 'departmentCode', 'departmentName', 'enrollmentYear']),
    loadByIds(StudentAccount, ids, ['studentId', 'name']),
    ProficiencySurveyDepartment.findAll(),
    skillSetsFor(ids),
  ]);
  const studentById = new Map(students.map((row) => [String(row.studentId).toUpperCase(), row]));
  const accountById = new Map(accounts.map((row) => [String(row.studentId).toUpperCase(), row]));
  const candidates = [];
  for (const row of roster) {
    const present = skills.get(row.studentId) || new Set();
    const student = studentById.get(row.studentId);
    const department = matchDepartment(departments, {
      departmentCode: student?.departmentCode,
      departmentName: row.departmentName || student?.departmentName,
    });
    if (!department || !isAutoCandidate(present)) continue;
    const account = accountById.get(row.studentId);
    candidates.push({
      studentId: row.studentId,
      studentName: student?.nameZh || account?.name || '',
      departmentCode: department.code,
      departmentName: row.departmentName || department.name || student?.departmentName || '',
      college: row.college,
      admissionYear: student?.enrollmentYear || null,
      grade: surveyGrade(row.gradeRaw),
      addedManually: false,
    });
  }
  return candidates;
}

async function loadByIds(Model, ids, attributes) {
  const rows = [];
  for (const part of chunk(ids)) {
    const found = await Model.findAll({
      where: { studentId: { [Op.in]: part } },
      attributes,
    });
    rows.push(...found);
  }
  return rows;
}

function summarizeRoster(rows) {
  const byDept = new Map();
  for (const row of rows) {
    const key = row.departmentCode || row.departmentName || '未分系';
    if (!byDept.has(key)) {
      byDept.set(key, { key, name: row.departmentName || key, count: 0 });
    }
    byDept.get(key).count += 1;
  }
  return {
    total: rows.length,
    departments: [...byDept.values()].sort((a, b) => b.count - a.count),
  };
}

async function generateRoster(access, id) {
  await requireManage(access);
  const survey = await loadSurvey(id);
  if (survey.status !== 'draft') throw fail(409, 'NOT_DRAFT', '發布後的名單要用個別增刪，不能整份重產');
  const candidates = await buildAutoRoster(survey.semesterId);
  await sequelize.transaction(async (transaction) => {
    await ProficiencySurveyMember.destroy({ where: { surveyId: survey.id }, transaction });
    if (candidates.length) {
      await ProficiencySurveyMember.bulkCreate(candidates.map((row) => ({
        ...row,
        surveyId: survey.id,
        status: 'not_submitted',
      })), { transaction });
    }
    await survey.update({ rosterGeneratedAt: new Date(), rosterRule: ROSTER_RULE }, { transaction });
  });
  return { survey: presentSurvey(survey), ...summarizeRoster(candidates) };
}

async function publishSurvey(access, id) {
  await requireManage(access);
  const survey = await loadSurvey(id);
  if (survey.status !== 'draft') throw fail(409, 'NOT_DRAFT', '這期調查已經發布');
  const count = await ProficiencySurveyMember.count({ where: activeWhere(survey.id) });
  if (!count) throw fail(409, 'ROSTER_EMPTY', '請先產生調查名單');
  await survey.update({ status: 'published', publishedAt: new Date() });
  await audit(survey.id, 'publish', access.user, { detail: { count } });
  let notify = null;
  if (survey.notifyDepartments) {
    notify = await notifyDepartments(access, survey.id, {});
  }
  return { survey: presentSurvey(await survey.reload()), notify };
}

async function closeSurvey(access, id) {
  await requireManage(access);
  const survey = await loadSurvey(id);
  if (survey.status !== 'published') throw fail(409, 'NOT_OPEN', '只有進行中的調查可以結案');
  const blocking = await ProficiencySurveyMember.count({
    where: { ...activeWhere(survey.id), status: { [Op.in]: CLOSE_BLOCKING } },
  });
  if (blocking) {
    throw fail(409, 'CLOSE_BLOCKED', '還有待審核、待補正、系所已確認尚未入庫，或入庫失敗，不能結案。未填報可以留下。');
  }
  await survey.update({ status: 'closed', closedAt: new Date() });
  await audit(survey.id, 'close', access.user);
  return presentSurvey(survey);
}

async function membersOf(surveyId, scope) {
  const rows = await ProficiencySurveyMember.findAll({ where: activeWhere(surveyId) });
  return rows.filter((row) => inScope(row, scope));
}

function dashboardFrom(members) {
  const total = members.length;
  const count = (pred) => members.filter(pred).length;
  const submitted = count((row) => SUBMITTED.has(row.status));
  const confirmed = count((row) => CONFIRMED.has(row.status));
  const byDept = new Map();
  for (const row of members) {
    const key = row.departmentCode || row.departmentName || '未分系';
    if (!byDept.has(key)) {
      byDept.set(key, {
        key,
        name: row.departmentName || key,
        code: row.departmentCode || '',
        total: 0,
        submitted: 0,
        confirmed: 0,
        notSubmitted: 0,
        pending: 0,
      });
    }
    const bucket = byDept.get(key);
    bucket.total += 1;
    if (SUBMITTED.has(row.status)) bucket.submitted += 1;
    if (CONFIRMED.has(row.status)) bucket.confirmed += 1;
    if (row.status === 'not_submitted') bucket.notSubmitted += 1;
    if (row.status === 'pending_review' || row.status === 'returned' || row.status === 'ingest_failed') {
      bucket.pending += 1;
    }
  }
  const rate = (num, den) => (den ? Math.round((num / den) * 1000) / 10 : 0);
  return {
    total,
    submitted,
    fillRate: rate(submitted, total),
    confirmed,
    processRate: rate(confirmed, total),
    ingested: count((row) => row.status === 'confirmed_score'),
    confirmedNone: count((row) => row.status === 'confirmed_none'),
    notSubmitted: count((row) => row.status === 'not_submitted'),
    pendingReview: count((row) => row.status === 'pending_review'),
    returned: count((row) => row.status === 'returned'),
    ingestFailed: count((row) => row.status === 'ingest_failed'),
    departments: [...byDept.values()]
      .map((row) => ({ ...row, fillRate: rate(row.submitted, row.total) }))
      .sort((a, b) => a.fillRate - b.fillRate),
  };
}

async function getSurvey(access, id) {
  const survey = await loadSurvey(id);
  const scope = await departmentScope(access);
  if (!access.manage && survey.status === 'draft') throw fail(403, 'FORBIDDEN', '系所看不到草稿');
  const members = await membersOf(survey.id, scope);
  return {
    survey: presentSurvey(survey),
    summary: dashboardFrom(members),
    examTypes: EXAM_TYPES,
    rosterRule: survey.rosterRule || ROSTER_RULE,
    cohortsPath: '/admin/learning-analytics/cohorts',
  };
}

async function listMembers(access, id, query) {
  const survey = await loadSurvey(id);
  const scope = await departmentScope(access);
  let rows = await membersOf(survey.id, scope);
  if (query.status) rows = rows.filter((row) => row.status === query.status);
  if (query.department) {
    const key = String(query.department);
    rows = rows.filter((row) => row.departmentCode === key || row.departmentName === key);
  }
  if (query.q) {
    const q = String(query.q).trim().toLowerCase();
    rows = rows.filter((row) => (
      String(row.studentId).toLowerCase().includes(q)
      || String(row.studentName).toLowerCase().includes(q)
    ));
  }
  rows.sort((a, b) => String(a.studentId).localeCompare(String(b.studentId), 'zh-Hant'));
  return { items: rows.map((row) => row.get({ plain: true })) };
}

async function findRosterStudent(semesterId, studentId) {
  const id = String(studentId || '').trim().toUpperCase();
  if (!id) throw fail(400, 'STUDENT_REQUIRED', '請填學號');
  const snap = await EtEnrollmentSnapshot.findOne({
    where: { semesterId, studentId: id, isActive: true },
  });
  if (!snap) throw fail(404, 'NOT_ON_ROSTER', '這位學生不在這學期的在學名冊');
  const [student, account, departments] = await Promise.all([
    Student.findOne({ where: { studentId: id } }),
    StudentAccount.findOne({ where: { studentId: id }, attributes: ['name'] }),
    ProficiencySurveyDepartment.findAll(),
  ]);
  const department = matchDepartment(departments, {
    departmentCode: student?.departmentCode,
    departmentName: snap.department || student?.departmentName,
  });
  if (!department) throw fail(409, 'NOT_IN_DEPARTMENT', '這位學生的系所不在 25 個調查系所內');
  return {
    studentId: id,
    studentName: student?.nameZh || account?.name || '',
    departmentCode: department.code,
    departmentName: snap.department || department.name,
    college: snap.college || null,
    admissionYear: student?.enrollmentYear || null,
    grade: surveyGrade(snap.grade),
  };
}

async function addMember(access, id, studentId) {
  await requireManage(access);
  const survey = await loadSurvey(id);
  if (survey.status === 'closed') throw fail(409, 'CLOSED', '已結案的調查不能改名單');
  const profile = await findRosterStudent(survey.semesterId, studentId);
  const existing = await ProficiencySurveyMember.findOne({
    where: { surveyId: survey.id, studentId: profile.studentId },
  });
  if (existing && !existing.removedAt) throw fail(409, 'ALREADY_LISTED', '這位學生已在名單');
  const payload = {
    ...profile,
    addedManually: true,
    removedAt: null,
    status: 'not_submitted',
    confirmedByCenter: false,
  };
  if (existing) await existing.update(payload);
  else await ProficiencySurveyMember.create({ ...payload, surveyId: survey.id });
  await audit(survey.id, 'add_student', access.user, { studentId: profile.studentId });
  return profile;
}

async function removeMember(access, id, studentId) {
  await requireManage(access);
  const survey = await loadSurvey(id);
  if (survey.status === 'closed') throw fail(409, 'CLOSED', '已結案的調查不能改名單');
  const sid = String(studentId || '').trim().toUpperCase();
  const member = await ProficiencySurveyMember.findOne({
    where: { surveyId: survey.id, studentId: sid, removedAt: null },
  });
  if (!member) throw fail(404, 'NOT_FOUND', '名單裡沒有這位學生');
  if (member.status !== 'not_submitted') {
    throw fail(409, 'ALREADY_STARTED', '已經填報或審核過的學生不能直接移除');
  }
  await member.update({ removedAt: new Date() });
  await audit(survey.id, 'remove_student', access.user, { studentId: sid });
  return { removed: true };
}

function cleanExam(raw, { submitting }) {
  const spec = examTypeOf(raw?.examType);
  if (!spec) {
    if (!submitting) return null;
    throw fail(400, 'EXAM_TYPE', '請選擇英檢種類');
  }
  const examDate = String(raw.examDate || '').slice(0, 10);
  if (submitting && !examDate) throw fail(400, 'EXAM_DATE', '請填測驗日期');
  if (examDate && examDate > todayTaipei()) throw fail(400, 'EXAM_DATE', '測驗日期不能晚於今天');
  const skills = {};
  for (const skill of spec.skills) {
    const source = raw.skills?.[skill] || {};
    const rawText = source.rawScore == null ? '' : String(source.rawScore).trim();
    const taken = spec.levelBased && (source.taken === true || source.taken === 'true');
    if (!rawText && !taken) continue;
    let rawScore = null;
    if (rawText) {
      const number = Number(rawText);
      const lowest = spec.code === 'TOEFL_IBT_2026' ? 1 : 1.0001;
      if (!Number.isFinite(number) || number < lowest) {
        throw fail(400, 'SCORE', spec.code === 'TOEFL_IBT_2026'
          ? '新制托福請填 1 到 6。沒考的技能請留空。'
          : '未考的技能請留空。不要填 0 或 1。');
      }
      rawScore = number;
    }
    skills[skill] = spec.levelBased ? { rawScore, taken: true } : { rawScore };
  }
  const level = spec.levelBased ? String(raw.level || '').trim().slice(0, 40) : '';
  if (submitting && spec.levelBased && !level) {
    throw fail(400, 'LEVEL_REQUIRED', '請填報考級別或測驗級別');
  }
  if (submitting) {
    const filled = Object.keys(skills);
    if (!filled.length) throw fail(400, 'SKILL_REQUIRED', '請至少填一個有考的技能');
    if (!spec.allowPartial && spec.skills.some((skill) => !skills[skill])) {
      throw fail(400, 'SKILL_REQUIRED', `${spec.label}要填齊列出的技能。沒考的種類請改選對的英檢。`);
    }
  }
  const exam = {
    examType: spec.code,
    examDate: examDate || null,
    level,
    skills,
    totalScore: raw.totalScore ? String(raw.totalScore).slice(0, 20) : '',
  };
  return { ...exam, skills: annotateExam(exam).skills };
}

function cleanSubmission(body, { submitting }) {
  if (typeof body?.hasScore !== 'boolean') throw fail(400, 'HAS_SCORE', '請選擇目前有沒有英檢成績');
  if (!body.hasScore) {
    return { hasScore: false, exams: [], declared: false };
  }
  const exams = Array.isArray(body.exams) ? body.exams : [];
  if (submitting && !exams.length) throw fail(400, 'EXAM_REQUIRED', '請至少填一筆英檢');
  if (exams.length > 5) throw fail(400, 'EXAM_LIMIT', '一次最多填 5 筆英檢');
  if (submitting && !body.declared) throw fail(400, 'DECLARE', '送出前請確認資料與證明文件相符');
  return {
    hasScore: true,
    exams: exams.map((exam) => cleanExam(exam, { submitting })).filter(Boolean),
    declared: !!body.declared,
  };
}

async function studentTask(studentId) {
  const sid = String(studentId || '').trim().toUpperCase();
  const survey = await ProficiencySurvey.findOne({
    where: { status: 'published' },
    order: [['publishedAt', 'DESC'], ['id', 'DESC']],
  });
  if (!survey) return { survey: null, member: null, submission: null, files: [] };
  const member = await ProficiencySurveyMember.findOne({
    where: { surveyId: survey.id, studentId: sid, removedAt: null },
  });
  // 不在這期名單上就不回調查內容。帳號頁因此不會出現入口，直接開網址也看不到調查名稱。
  if (!member) {
    return { survey: null, member: null, submission: null, files: [] };
  }
  const submission = await ProficiencySurveySubmission.findOne({
    where: { memberId: member.id },
    order: [['id', 'DESC']],
  });
  const files = submission
    ? await ProficiencySurveyFile.findAll({ where: { submissionId: submission.id } })
    : [];
  return {
    survey: presentSurvey(survey),
    member: member.get({ plain: true }),
    submission: submission ? submission.get({ plain: true }) : null,
    files: files.map((file) => ({
      id: file.id,
      originalName: file.originalName,
      mime: file.mime,
      size: file.size,
    })),
    examTypes: EXAM_TYPES,
    today: todayTaipei(),
  };
}

async function saveStudentSubmission(studentId, body, { submitting }) {
  const task = await studentTask(studentId);
  if (!task.survey || !task.member) throw fail(404, 'NOT_IN_SURVEY', '這期調查名單沒有你');
  const today = todayTaipei();
  const cleaned = cleanSubmission(body, { submitting });
  await sequelize.transaction(async (transaction) => {
    const member = await lockMemberById(task.member.id, transaction);
    assertStudentCanEdit(member, task.survey, today, { submitting });
    assertRevision(member, body?.expectedRevision);
    let submission = await lockLatestSubmission(member.id, transaction);
    if (!submission) {
      submission = await ProficiencySurveySubmission.create({
        memberId: member.id,
        hasScore: cleaned.hasScore,
        exams: cleaned.exams,
        declared: cleaned.declared,
      }, { transaction });
    }
    const fileCount = await ProficiencySurveyFile.count({
      where: { submissionId: submission.id },
      transaction,
    });
    if (submitting && cleaned.hasScore && (fileCount < 1 || fileCount > MAX_FILES)) {
      throw fail(400, 'FILE_REQUIRED', '有成績時請上傳 1 到 3 個證明檔');
    }
    if (!cleaned.hasScore) {
      await removeSubmissionFiles(submission.id, transaction);
    }
    await submission.update({
      hasScore: cleaned.hasScore,
      exams: cleaned.exams,
      declared: cleaned.declared,
      submittedAt: submitting ? new Date() : submission.submittedAt,
      ingestStatus: 'none',
      ingestError: null,
      returnReason: submitting ? null : submission.returnReason,
    }, { transaction });
    await bumpRevision(
      member,
      submitting ? { status: 'pending_review', confirmedByCenter: false } : {},
      transaction,
    );
  });
  return studentTask(studentId);
}

function ensureUploadDir() {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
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

async function removeSubmissionFiles(submissionId, transaction) {
  const files = await ProficiencySurveyFile.findAll({ where: { submissionId }, transaction });
  for (const file of files) {
    const full = resolveStoredFile(file.storedName);
    if (full && fs.existsSync(full)) fs.unlinkSync(full);
    await file.destroy({ transaction });
  }
}

async function withEditableSubmission(studentId, expectedRevision, work) {
  const task = await studentTask(studentId);
  if (!task.survey || !task.member) throw fail(404, 'NOT_IN_SURVEY', '這期調查名單沒有你');
  await sequelize.transaction(async (transaction) => {
    const member = await lockMemberById(task.member.id, transaction);
    assertStudentCanEdit(member, task.survey, todayTaipei(), { submitting: false });
    assertRevision(member, expectedRevision);
    let submission = await lockLatestSubmission(member.id, transaction);
    if (!submission) {
      submission = await ProficiencySurveySubmission.create({
        memberId: member.id,
        hasScore: true,
        exams: [],
        declared: false,
      }, { transaction });
    }
    await work(submission, transaction);
    await bumpRevision(member, {}, transaction);
  });
  return studentTask(studentId);
}

async function addStudentFile(studentId, file, expectedRevision) {
  return withEditableSubmission(studentId, expectedRevision, async (submission, transaction) => {
    const count = await ProficiencySurveyFile.count({
      where: { submissionId: submission.id },
      transaction,
    });
    if (count >= MAX_FILES) throw fail(400, 'FILE_LIMIT', '每筆最多 3 個證明檔');
    await ProficiencySurveyFile.create({
      submissionId: submission.id,
      storedName: file.filename,
      originalName: safeNormalizeFilename(file.originalname || 'score').slice(0, 255),
      mime: file.mimetype,
      size: file.size,
    }, { transaction });
  });
}

async function deleteStudentFile(studentId, fileId, expectedRevision) {
  return withEditableSubmission(studentId, expectedRevision, async (submission, transaction) => {
    const file = await ProficiencySurveyFile.findOne({
      where: { id: fileId, submissionId: submission.id },
      transaction,
    });
    if (!file) throw fail(404, 'NOT_FOUND', '找不到檔案');
    const full = resolveStoredFile(file.storedName);
    if (full && fs.existsSync(full)) fs.unlinkSync(full);
    await file.destroy({ transaction });
  });
}

function presentSubmission(submission) {
  if (!submission) return null;
  const plain = submission.get ? submission.get({ plain: true }) : submission;
  return {
    ...plain,
    exams: (plain.exams || []).map((exam) => ({
      ...exam,
      skills: annotateExam(exam).skills,
    })),
  };
}

async function memberDetail(access, surveyId, memberId) {
  const survey = await loadSurvey(surveyId);
  const scope = await departmentScope(access);
  const member = await ProficiencySurveyMember.findOne({
    where: { id: memberId, surveyId: survey.id, removedAt: null },
  });
  if (!member || !inScope(member, scope)) throw fail(404, 'NOT_FOUND', '找不到這位學生');
  const submission = await ProficiencySurveySubmission.findOne({
    where: { memberId: member.id },
    order: [['id', 'DESC']],
  });
  const files = submission
    ? await ProficiencySurveyFile.findAll({ where: { submissionId: submission.id } })
    : [];
  return {
    survey: presentSurvey(survey),
    member: member.get({ plain: true }),
    submission: presentSubmission(submission),
    files: files.map((file) => ({
      id: file.id,
      originalName: file.originalName,
      mime: file.mime,
      size: file.size,
    })),
  };
}

async function sameExamDecision(studentId, exam, skills, transaction) {
  const dedupeKey = buildExternalExamDedupeKey({
    studentId,
    examDate: exam.examDate,
    examType: exam.examType,
  });
  const official = await ExamAttempt.findOne({
    where: { dedupeKey },
    include: [{ model: ExamAttemptSkillScore, as: 'skillScores', required: false }],
    transaction,
  });
  if (official) {
    return {
      decision: decideIngest(official.skillScores, skills),
      dedupeKey,
      studentPk: official.studentPk,
    };
  }
  const legacy = await EtExamAttempt.findOne({
    where: { studentId, testType: exam.examType, testDate: exam.examDate, status: 'valid' },
    include: [{ model: EtExamAttemptSkillScore, as: 'skillScores', required: false }],
    transaction,
  });
  if (legacy) {
    const decision = decideIngest(legacy.skillScores, skills);
    if (decision === 'conflict') return { decision, dedupeKey };
    if (decision === 'already') return { decision: 'already', dedupeKey };
  }
  return { decision: 'create', dedupeKey };
}

async function writeExams(studentId, exams, semesterId, transaction) {
  const student = await Student.findOne({ where: { studentId }, transaction });
  if (!student) throw fail(409, 'NO_STUDENT', '學籍主檔沒有這個學號，無法寫入正式成績');
  for (const exam of exams) {
    const mapped = mapIncomingExam(exam);
    if (!mapped.ok) {
      throw fail(409, 'CEFR_UNMAPPED', '對不出 CEFR，原始分數已保留，這筆不算已入庫');
    }
    const { decision, dedupeKey } = await sameExamDecision(student.studentId, exam, mapped.skills, transaction);
    if (decision === 'conflict') {
      throw fail(409, 'INGEST_CONFLICT', '同一天、同一種類的英檢已在系統，內容不同，沒有覆寫');
    }
    if (decision === 'already') continue;
    let attempt;
    try {
      attempt = await ExamAttempt.create({
        studentPk: student.id,
        studentId: student.studentId,
        semesterId: semesterId || null,
        sourceType: 'EXTERNAL',
        sourceRef: 'proficiency_survey',
        examVendor: exam.examType,
        examScope: examScopeOf(mapped.skills),
        examDate: exam.examDate,
        status: 'valid',
        rawPayload: { origin: 'proficiency_survey', totalScore: exam.totalScore || null, level: exam.level || null },
        dedupeKey,
      }, { transaction });
    } catch (error) {
      if (error?.name === 'SequelizeUniqueConstraintError') {
        throw fail(409, 'INGEST_CONFLICT', '同一天、同一種類的英檢已在系統，內容不同，沒有覆寫');
      }
      throw error;
    }
    for (const skill of mapped.skills) {
      await ExamAttemptSkillScore.create({
        attemptId: attempt.id,
        skill: skill.skill,
        rawScore: skill.rawScore,
        rawLevel: exam.level ? String(exam.level).slice(0, 20) : null,
        cefrLevel: skill.cefr,
        cefrRank: skill.cefrRank,
        isInferred: true,
        mappingVersion: mapped.mappingVersion,
      }, { transaction });
    }
  }
}

async function approveMember(access, surveyId, memberId, body) {
  const detail = await memberDetail(access, surveyId, memberId);
  if (detail.survey.status !== 'published') throw fail(409, 'NOT_OPEN', '這期調查不在審核階段');
  assertReviewerDeadline(access, detail.survey);
  const checks = body?.checks || {};
  const note = body?.note ? String(body.note).slice(0, 500) : null;
  let studentId = detail.member.studentId;
  let confirmedNone = false;
  await sequelize.transaction(async (transaction) => {
    const member = await lockMemberById(detail.member.id, transaction);
    assertRevision(member, body?.expectedRevision);
    const submission = await lockLatestSubmission(member.id, transaction);
    if (!submission || member.status !== 'pending_review') {
      throw fail(409, 'NOT_REVIEWABLE', '這筆目前不能審核');
    }
    studentId = member.studentId;
    if (!submission.hasScore) {
      if (!checks.identity || !checks.none) {
        throw fail(400, 'CHECKS', '請確認學生身分，以及尚未取得成績');
      }
      confirmedNone = true;
      await bumpRevision(member, {
        status: 'confirmed_none',
        confirmedByCenter: Boolean(access.manage),
      }, transaction);
      await submission.update({
        ingestStatus: 'skipped',
        ingestError: null,
        reviewNote: note,
        reviewedAt: new Date(),
        reviewedBy: actorName(access.user),
      }, { transaction });
      return;
    }
    if (!checks.identity || !checks.examMeta || !checks.scores) {
      throw fail(400, 'CHECKS', '三項確認都要勾選才能通過');
    }
    await bumpRevision(member, {
      status: 'dept_confirmed',
      confirmedByCenter: Boolean(access.manage),
    }, transaction);
    await submission.update({
      ingestStatus: 'none',
      ingestError: null,
      reviewNote: note,
      reviewedAt: new Date(),
      reviewedBy: actorName(access.user),
    }, { transaction });
  });
  await audit(surveyId, confirmedNone ? 'confirm_none' : 'dept_confirm', access.user, { studentId });
  return memberDetail(access, surveyId, memberId);
}

async function ingestMember(access, surveyId, memberId, body) {
  await requireManage(access);
  const detail = await memberDetail(access, surveyId, memberId);
  if (detail.survey.status !== 'published') throw fail(409, 'NOT_OPEN', '這期調查不在審核階段');
  const studentId = detail.member.studentId;
  try {
    await sequelize.transaction(async (transaction) => {
      const member = await lockMemberById(detail.member.id, transaction);
      assertRevision(member, body?.expectedRevision);
      const submission = await lockLatestSubmission(member.id, transaction);
      if (!submission?.hasScore || !['dept_confirmed', 'ingest_failed'].includes(member.status)) {
        throw fail(409, 'NOT_INGESTABLE', '這筆還沒有經系所確認，或沒有成績可入庫');
      }
      await writeExams(member.studentId, submission.exams || [], detail.survey.semesterId, transaction);
      await bumpRevision(member, { status: 'confirmed_score' }, transaction);
      await submission.update({
        ingestStatus: 'ingested',
        ingestError: null,
        reviewedAt: new Date(),
        reviewedBy: actorName(access.user),
      }, { transaction });
    });
  } catch (error) {
    if (error instanceof SurveyError && ['INGEST_CONFLICT', 'CEFR_UNMAPPED', 'NO_STUDENT'].includes(error.code)) {
      await sequelize.transaction(async (transaction) => {
        const member = await lockMemberById(detail.member.id, transaction);
        if (!['dept_confirmed', 'ingest_failed'].includes(member.status)) {
          throw fail(409, 'NOT_INGESTABLE', '這筆狀態已變更，沒有寫入入庫失敗');
        }
        const submission = await lockLatestSubmission(member.id, transaction);
        await bumpRevision(member, { status: 'ingest_failed' }, transaction);
        if (submission) {
          await submission.update({
            ingestStatus: 'failed',
            ingestError: error.message,
            reviewedAt: new Date(),
            reviewedBy: actorName(access.user),
          }, { transaction });
        }
      });
      await audit(surveyId, 'ingest_failed', access.user, { studentId });
      return memberDetail(access, surveyId, memberId);
    }
    throw error;
  }
  await audit(surveyId, 'ingest', access.user, { studentId });
  return memberDetail(access, surveyId, memberId);
}

async function returnMember(access, surveyId, memberId, body) {
  const detail = await memberDetail(access, surveyId, memberId);
  if (detail.survey.status !== 'published') throw fail(409, 'NOT_OPEN', '這期調查不在審核階段');
  assertReviewerDeadline(access, detail.survey);
  const reason = String(body?.reason || '').trim();
  if (!reason) throw fail(400, 'REASON_REQUIRED', '退回時請填原因');
  let studentId = detail.member.studentId;
  await sequelize.transaction(async (transaction) => {
    const member = await lockMemberById(detail.member.id, transaction);
    assertRevision(member, body?.expectedRevision);
    const submission = await lockLatestSubmission(member.id, transaction);
    if (!submission || !['pending_review', 'dept_confirmed', 'ingest_failed'].includes(member.status)) {
      throw fail(409, 'NOT_REVIEWABLE', '這筆目前不能退回');
    }
    studentId = member.studentId;
    await bumpRevision(member, { status: 'returned', confirmedByCenter: false }, transaction);
    await submission.update({
      returnReason: reason.slice(0, 500),
      reviewNote: body?.note ? String(body.note).slice(0, 500) : submission.reviewNote,
      reviewedAt: new Date(),
      reviewedBy: actorName(access.user),
    }, { transaction });
  });
  await audit(surveyId, 'return', access.user, { studentId });
  return memberDetail(access, surveyId, memberId);
}

async function openFile(access, surveyId, fileId, studentId) {
  const file = await ProficiencySurveyFile.findByPk(fileId);
  if (!file) throw fail(404, 'NOT_FOUND', '找不到檔案');
  const submission = await ProficiencySurveySubmission.findByPk(file.submissionId);
  const member = submission
    ? await ProficiencySurveyMember.findByPk(submission.memberId)
    : null;
  if (!member || String(member.surveyId) !== String(surveyId)) throw fail(404, 'NOT_FOUND', '找不到檔案');
  if (studentId) {
    if (String(member.studentId).toUpperCase() !== String(studentId).toUpperCase()) {
      throw fail(403, 'FORBIDDEN', '不能查看別人的證明');
    }
  } else {
    const scope = await departmentScope(access);
    if (!inScope(member, scope)) throw fail(403, 'FORBIDDEN', '不能查看其他系所的證明');
  }
  const full = resolveStoredFile(file.storedName);
  if (!full || !fs.existsSync(full)) throw fail(404, 'NOT_FOUND', '檔案不在伺服器上');
  return { full, file };
}

async function listDepartments(access) {
  await requireManage(access);
  const rows = await ProficiencySurveyDepartment.findAll({ order: [['code', 'ASC']] });
  return { items: rows.map((row) => row.get({ plain: true })) };
}

async function updateDepartment(access, code, body) {
  await requireManage(access);
  const row = await ProficiencySurveyDepartment.findByPk(code);
  if (!row) throw fail(404, 'NOT_FOUND', '找不到系所');
  const email = String(body.email || '').trim().toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+$/.test(email)) throw fail(400, 'EMAIL', '通知信箱格式不對');
  await row.update({
    name: body.name ? String(body.name).trim().slice(0, 120) : row.name,
    contactName: body.contactName != null ? String(body.contactName).trim().slice(0, 50) : row.contactName,
    email: body.email != null ? email.slice(0, 120) : row.email,
    reviewerUsername: body.reviewerUsername != null
      ? String(body.reviewerUsername).trim().toUpperCase().slice(0, 50)
      : row.reviewerUsername,
    codePending: body.codePending != null ? !!body.codePending : row.codePending,
  });
  return row.get({ plain: true });
}

async function sendOne(to, subject, text) {
  try {
    await sendRawMail('reservationManualNotice', { to, subject, text });
    return { to, ok: true };
  } catch (error) {
    const code = error?.code === 'EMAIL_TRANSPORT_NOT_CONFIGURED' || /not configured/i.test(error?.message || '')
      ? 'not_configured'
      : 'failed';
    return { to, ok: false, code };
  }
}

async function notifyDepartments(access, id, body) {
  await requireManage(access);
  const survey = await loadSurvey(id);
  if (survey.status === 'draft') throw fail(409, 'NOT_PUBLISHED', '請先發布再寄信');
  const members = await membersOf(survey.id, null);
  const summary = dashboardFrom(members);
  const selected = new Set((body.departmentKeys || []).map(String));
  const departments = await ProficiencySurveyDepartment.findAll();
  const targets = summary.departments.filter((row) => !selected.size || selected.has(row.key) || selected.has(row.code));
  const subject = String(body.subject || `【EEARS】${survey.name}`).slice(0, 120);
  const intro = String(body.body || '本校推行雙語計畫，為了解學生英語能力，請協助調查填報。').slice(0, 1000);
  const link = `${appBase()}/admin/proficiency-surveys`;
  const results = [];
  for (const target of targets) {
    const contact = departments.find((row) => row.code === target.code || compactName(row.name) === compactName(target.name));
    const email = String(contact?.email || '').trim();
    if (!email) {
      results.push({ department: target.name, ok: false, code: 'no_email' });
      continue;
    }
    const text = [
      `${contact.contactName || '系所承辦人'}您好：`,
      '',
      intro,
      '',
      `${target.name}：應調查 ${target.total} 人，已填報 ${target.submitted} 人，尚未填報 ${target.notSubmitted} 人。`,
      `學生填報至 ${survey.studentEnd}，系所審核至 ${survey.reviewEnd}。`,
      `請登入 EEARS 查看：${link}`,
    ].join('\n');
    const sent = await sendOne(email, subject, text);
    results.push({ department: target.name, ok: sent.ok, code: sent.code || null });
  }
  await audit(survey.id, 'notify_departments', access.user, {
    detail: { sent: results.filter((row) => row.ok).length, failed: results.filter((row) => !row.ok).length },
  });
  return { results };
}

function assertReviewerDeadline(access, survey) {
  if (access.manage || reviewStillOpen(survey)) return;
  throw fail(409, 'REVIEW_CLOSED', '已過系所審核截止日。查看仍可使用，通過與退回已關閉。');
}

module.exports = {
  ALLOWED_EXT,
  ALLOWED_MIME,
  MAX_FILES,
  UPLOAD_DIR,
  SurveyError,
  addMember,
  addStudentFile,
  approveMember,
  ingestMember,
  isStudentLockedStatus,
  isCenterConfirmed,
  revisionMatches,
  closeSurvey,
  createSurvey,
  deleteStudentFile,
  ensureUploadDir,
  generateRoster,
  getSurvey,
  listDepartments,
  listMembers,
  listSurveys,
  memberDetail,
  notifyDepartments,
  openFile,
  publishSurvey,
  removeMember,
  returnMember,
  saveStudentSubmission,
  storedFileName,
  studentTask,
  updateDepartment,
  updateDraft,
};
