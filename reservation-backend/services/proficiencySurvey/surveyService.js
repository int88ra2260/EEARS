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
  matchDepartment,
  surveyGrade,
  todayTaipei,
} = require('./eligibility');
const { decideIngest, incomingSkillRows } = require('./ingestExam');

const UPLOAD_DIR = path.resolve(__dirname, '../../private/proficiency-surveys');
const ALLOWED_EXT = new Set(['.pdf', '.jpg', '.jpeg', '.png']);
const ALLOWED_MIME = new Set(['application/pdf', 'image/jpeg', 'image/png']);
const MAX_FILES = 3;
const SUBMITTED = new Set(['pending_review', 'returned', 'confirmed_score', 'confirmed_none', 'ingest_failed']);
const CONFIRMED = new Set(['confirmed_score', 'confirmed_none']);
const LOCKED = new Set(['pending_review', 'confirmed_score', 'confirmed_none', 'ingest_failed']);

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

async function actorEmail(user) {
  if (user?.id) {
    const teacher = await Teacher.findByPk(user.id, { attributes: ['email'] });
    if (teacher?.email) return String(teacher.email).trim().toLowerCase();
  }
  return String(user?.email || '').trim().toLowerCase();
}

async function departmentScope(access) {
  if (access.manage) return null;
  const email = await actorEmail(access.user);
  const rows = await ProficiencySurveyDepartment.findAll();
  const mine = rows.filter((row) => String(row.email || '').trim().toLowerCase() === email);
  if (!mine.length) throw fail(403, 'NO_DEPARTMENT', '這個帳號的信箱沒有對到系所承辦人');
  return mine;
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
  }
  return sets;
}

async function buildAutoRoster(semesterId) {
  const snaps = await EtEnrollmentSnapshot.findAll({
    where: { semesterId, isActive: true },
    attributes: ['studentId', 'grade', 'department', 'college'],
  });
  const seen = new Set();
  const roster = [];
  for (const snap of snaps) {
    const studentId = String(snap.studentId || '').trim().toUpperCase();
    if (!studentId || seen.has(studentId)) continue;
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
    if (!isAutoCandidate(row.gradeRaw, present)) continue;
    const student = studentById.get(row.studentId);
    const account = accountById.get(row.studentId);
    const department = matchDepartment(departments, {
      departmentCode: student?.departmentCode,
      departmentName: row.departmentName || student?.departmentName,
    });
    candidates.push({
      studentId: row.studentId,
      studentName: student?.nameZh || account?.name || '',
      departmentCode: department?.code || student?.departmentCode || null,
      departmentName: row.departmentName || department?.name || student?.departmentName || '',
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
  return {
    studentId: id,
    studentName: student?.nameZh || account?.name || '',
    departmentCode: department?.code || student?.departmentCode || null,
    departmentName: snap.department || department?.name || '',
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
  const payload = { ...profile, addedManually: true, removedAt: null, status: 'not_submitted' };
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
    const cefrText = source.cefr == null ? '' : String(source.cefr).trim();
    if (!rawText && !cefrText) continue;
    let rawScore = null;
    if (rawText) {
      const number = Number(rawText);
      if (!Number.isFinite(number) || number <= 1) {
        throw fail(400, 'SCORE', '未考的技能請留空。不要填 0 或 1。');
      }
      rawScore = number;
    }
    const { normalizeCefr } = require('../learningJourney/utils/cefr');
    const cefr = cefrText ? normalizeCefr(cefrText) : null;
    if (cefrText && !cefr) throw fail(400, 'CEFR', 'CEFR 請填 A1 到 C2');
    skills[skill] = { rawScore, cefr };
  }
  if (submitting) {
    const filled = Object.keys(skills);
    if (!filled.length) throw fail(400, 'SKILL_REQUIRED', '請至少填一個有考的技能');
    if (!spec.allowPartial && spec.skills.some((skill) => !skills[skill])) {
      throw fail(400, 'SKILL_REQUIRED', `${spec.label}要填齊列出的技能。沒考的種類請改選對的英檢。`);
    }
  }
  return {
    examType: spec.code,
    examDate: examDate || null,
    skills,
    totalScore: raw.totalScore ? String(raw.totalScore).slice(0, 20) : '',
    overallCefr: raw.overallCefr ? String(raw.overallCefr).slice(0, 8) : '',
    note: raw.note ? String(raw.note).slice(0, 200) : '',
  };
}

function cleanSubmission(body, { submitting }) {
  if (typeof body?.hasScore !== 'boolean') throw fail(400, 'HAS_SCORE', '請選擇目前有沒有英檢成績');
  if (!body.hasScore) {
    if (submitting && !body.declared) throw fail(400, 'DECLARE', '送出前請確認資料與實際情況相符');
    return { hasScore: false, exams: [], declared: !!body.declared };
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
  if (!member) {
    return { survey: presentSurvey(survey), member: null, submission: null, files: [], examTypes: EXAM_TYPES };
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
  if (LOCKED.has(task.member.status)) throw fail(409, 'LOCKED', '這筆已送出或已確認，不能再改');
  const today = todayTaipei();
  const correcting = task.member.status === 'returned';
  if (submitting && !correcting && today > task.survey.studentEnd && task.member.status === 'not_submitted') {
    throw fail(409, 'DEADLINE', '已過填報截止日，這筆維持未填報');
  }
  if (task.survey.studentStart && today < task.survey.studentStart) {
    throw fail(409, 'NOT_OPEN', '還沒到填報開始日');
  }
  const cleaned = cleanSubmission(body, { submitting });
  let submission = task.submission
    ? await ProficiencySurveySubmission.findByPk(task.submission.id)
    : null;
  if (!submission) {
    submission = await ProficiencySurveySubmission.create({
      memberId: task.member.id,
      hasScore: cleaned.hasScore,
      exams: cleaned.exams,
      declared: cleaned.declared,
    });
  }
  const fileCount = await ProficiencySurveyFile.count({ where: { submissionId: submission.id } });
  if (submitting && cleaned.hasScore && (fileCount < 1 || fileCount > MAX_FILES)) {
    throw fail(400, 'FILE_REQUIRED', '有成績時請上傳 1 到 3 個證明檔');
  }
  if (!cleaned.hasScore) {
    await removeSubmissionFiles(submission.id);
  }
  const member = await ProficiencySurveyMember.findByPk(task.member.id);
  await submission.update({
    hasScore: cleaned.hasScore,
    exams: cleaned.exams,
    declared: cleaned.declared,
    submittedAt: submitting ? new Date() : submission.submittedAt,
    ingestStatus: 'none',
    ingestError: null,
    returnReason: submitting ? null : submission.returnReason,
  });
  if (submitting) await member.update({ status: 'pending_review' });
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

async function removeSubmissionFiles(submissionId) {
  const files = await ProficiencySurveyFile.findAll({ where: { submissionId } });
  for (const file of files) {
    const full = resolveStoredFile(file.storedName);
    if (full && fs.existsSync(full)) fs.unlinkSync(full);
    await file.destroy();
  }
}

async function editableSubmission(studentId) {
  const task = await studentTask(studentId);
  if (!task.member) throw fail(404, 'NOT_IN_SURVEY', '這期調查名單沒有你');
  if (LOCKED.has(task.member.status)) {
    throw fail(409, 'LOCKED', '審核中或已確認的附件不能更換');
  }
  let submission = task.submission
    ? await ProficiencySurveySubmission.findByPk(task.submission.id)
    : null;
  if (!submission) {
    submission = await ProficiencySurveySubmission.create({
      memberId: task.member.id,
      hasScore: true,
      exams: [],
      declared: false,
    });
  }
  return submission;
}

async function addStudentFile(studentId, file) {
  const submission = await editableSubmission(studentId);
  const count = await ProficiencySurveyFile.count({ where: { submissionId: submission.id } });
  if (count >= MAX_FILES) throw fail(400, 'FILE_LIMIT', '每筆最多 3 個證明檔');
  await ProficiencySurveyFile.create({
    submissionId: submission.id,
    storedName: file.filename,
    originalName: safeNormalizeFilename(file.originalname || 'score').slice(0, 255),
    mime: file.mimetype,
    size: file.size,
  });
  return studentTask(studentId);
}

async function deleteStudentFile(studentId, fileId) {
  const submission = await editableSubmission(studentId);
  const file = await ProficiencySurveyFile.findOne({
    where: { id: fileId, submissionId: submission.id },
  });
  if (!file) throw fail(404, 'NOT_FOUND', '找不到檔案');
  const full = resolveStoredFile(file.storedName);
  if (full && fs.existsSync(full)) fs.unlinkSync(full);
  await file.destroy();
  return studentTask(studentId);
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
    submission: submission ? submission.get({ plain: true }) : null,
    files: files.map((file) => ({
      id: file.id,
      originalName: file.originalName,
      mime: file.mime,
      size: file.size,
    })),
  };
}

async function writeExams(studentId, exams, actor, transaction) {
  for (const exam of exams) {
    const skills = incomingSkillRows(exam.skills);
    if (!skills.length) throw fail(400, 'SKILL_REQUIRED', '沒有可入庫的技能分數');
    const existing = await EtExamAttempt.findOne({
      where: { studentId, testType: exam.examType, testDate: exam.examDate },
      include: [{ model: EtExamAttemptSkillScore, as: 'skillScores', required: false }],
      transaction,
    });
    const decision = decideIngest(existing ? existing.skillScores : null, skills);
    if (decision === 'conflict') {
      throw fail(409, 'INGEST_CONFLICT', '同一天、同一種類的英檢已在系統，內容不同，沒有覆寫');
    }
    if (decision === 'already') continue;
    let attempt;
    try {
      attempt = await EtExamAttempt.create({
        studentId,
        examType: exam.examType,
        examDate: exam.examDate,
        testType: exam.examType,
        testDate: exam.examDate,
        source: 'proficiency_survey',
        sourceType: 'proficiency_survey',
        status: 'valid',
        createdBy: actorName(actor),
        rawPayload: { origin: 'proficiency_survey', totalScore: exam.totalScore || null },
      }, { transaction });
    } catch (error) {
      if (error?.name === 'SequelizeUniqueConstraintError') {
        throw fail(409, 'INGEST_CONFLICT', '同一天、同一種類的英檢已在系統，內容不同，沒有覆寫');
      }
      throw error;
    }
    for (const skill of skills) {
      await EtExamAttemptSkillScore.create({
        attemptId: attempt.id,
        skill: skill.skill,
        rawScore: skill.rawScore,
        cefr: skill.cefr,
        cefrRank: skill.cefrRank,
        isInferred: false,
      }, { transaction });
    }
  }
}

async function approveMember(access, surveyId, memberId, body) {
  const detail = await memberDetail(access, surveyId, memberId);
  if (detail.survey.status !== 'published') throw fail(409, 'NOT_OPEN', '這期調查不在審核階段');
  const member = await ProficiencySurveyMember.findByPk(detail.member.id);
  const submission = detail.submission
    ? await ProficiencySurveySubmission.findByPk(detail.submission.id)
    : null;
  if (!submission || (member.status !== 'pending_review' && member.status !== 'ingest_failed')) {
    throw fail(409, 'NOT_REVIEWABLE', '這筆目前不能審核');
  }
  const checks = body?.checks || {};
  const note = body?.note ? String(body.note).slice(0, 500) : null;
  if (!submission.hasScore) {
    if (!checks.identity || !checks.none) {
      throw fail(400, 'CHECKS', '請確認學生身分，以及尚未取得成績');
    }
    await sequelize.transaction(async (transaction) => {
      await member.update({ status: 'confirmed_none' }, { transaction });
      await submission.update({
        ingestStatus: 'skipped',
        ingestError: null,
        reviewNote: note,
        reviewedAt: new Date(),
        reviewedBy: actorName(access.user),
      }, { transaction });
    });
    await audit(surveyId, 'confirm_none', access.user, { studentId: member.studentId });
    return memberDetail(access, surveyId, memberId);
  }
  if (!checks.identity || !checks.examMeta || !checks.scores) {
    throw fail(400, 'CHECKS', '三項確認都要勾選才能通過');
  }
  try {
    await sequelize.transaction(async (transaction) => {
      await writeExams(member.studentId, submission.exams || [], access.user, transaction);
      await member.update({ status: 'confirmed_score' }, { transaction });
      await submission.update({
        ingestStatus: 'ingested',
        ingestError: null,
        reviewNote: note,
        reviewedAt: new Date(),
        reviewedBy: actorName(access.user),
      }, { transaction });
    });
  } catch (error) {
    if (error instanceof SurveyError && error.code === 'INGEST_CONFLICT') {
      await member.update({ status: 'ingest_failed' });
      await submission.update({
        ingestStatus: 'failed',
        ingestError: error.message,
        reviewNote: note,
        reviewedAt: new Date(),
        reviewedBy: actorName(access.user),
      });
      await audit(surveyId, 'ingest_failed', access.user, { studentId: member.studentId });
      return memberDetail(access, surveyId, memberId);
    }
    throw error;
  }
  await audit(surveyId, 'ingest', access.user, { studentId: member.studentId });
  return memberDetail(access, surveyId, memberId);
}

async function returnMember(access, surveyId, memberId, body) {
  const detail = await memberDetail(access, surveyId, memberId);
  if (detail.survey.status !== 'published') throw fail(409, 'NOT_OPEN', '這期調查不在審核階段');
  const reason = String(body?.reason || '').trim();
  if (!reason) throw fail(400, 'REASON_REQUIRED', '退回時請填原因');
  const member = await ProficiencySurveyMember.findByPk(detail.member.id);
  const submission = detail.submission
    ? await ProficiencySurveySubmission.findByPk(detail.submission.id)
    : null;
  if (!submission || !['pending_review', 'ingest_failed'].includes(member.status)) {
    throw fail(409, 'NOT_REVIEWABLE', '這筆目前不能退回');
  }
  await member.update({ status: 'returned' });
  await submission.update({
    returnReason: reason.slice(0, 500),
    reviewNote: body?.note ? String(body.note).slice(0, 500) : submission.reviewNote,
    reviewedAt: new Date(),
    reviewedBy: actorName(access.user),
  });
  await audit(surveyId, 'return', access.user, { studentId: member.studentId });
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

async function remindStudents(access, id, body) {
  const survey = await loadSurvey(id);
  const scope = await departmentScope(access);
  const ids = (body.memberIds || []).map(Number).filter(Boolean);
  let members = await membersOf(survey.id, scope);
  members = members.filter((row) => (
    ['not_submitted', 'returned'].includes(row.status)
    && (!ids.length || ids.includes(row.id))
  ));
  const accounts = await loadByIds(
    StudentAccount,
    members.map((row) => row.studentId),
    ['studentId', 'email'],
  );
  const emailById = new Map(accounts.map((row) => [String(row.studentId).toUpperCase(), row.email]));
  const link = `${appBase()}/student/proficiency-survey`;
  let sent = 0;
  let failed = 0;
  for (const member of members) {
    const email = emailById.get(member.studentId);
    if (!email) {
      failed += 1;
      continue;
    }
    const result = await sendOne(
      email,
      `【EEARS】${survey.name}`,
      `請登入 EEARS 完成英語能力調查。即使尚未取得成績也可以回報。\n填報期限：${survey.studentEnd}\n${link}`,
    );
    if (result.ok) sent += 1;
    else failed += 1;
  }
  await audit(survey.id, 'remind_students', access.user, { detail: { sent, failed } });
  return { sent, failed, targeted: members.length };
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
  remindStudents,
  removeMember,
  returnMember,
  saveStudentSubmission,
  storedFileName,
  studentTask,
  updateDepartment,
  updateDraft,
};
