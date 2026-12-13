'use strict';

const { Op } = require('sequelize');
const dayjs = require('dayjs');
const utc = require('dayjs/plugin/utc');
const timezone = require('dayjs/plugin/timezone');
const {
  Class,
  ClassMembership,
  ClassCreditAllocation,
  ClassCreditAdjustment,
  ActivityParticipation,
  Settings,
  sequelize,
} = require('../models');
const { SEMESTER_RANGES } = require('../utils/semesterConstants');
const { classCreditAdjustmentFollowUp } = require('../utils/studentNoticeCopy');
const {
  roundHours,
  roundSignedHours,
  hoursToPoints,
  signedHoursToPoints,
  combineClassCredit,
  hoursForEventType,
  hoursForEwlParticipation,
  ENGLISH_TABLE_45_MIN_FROM,
} = require('../utils/classCreditHours');

dayjs.extend(utc);
dayjs.extend(timezone);

const TZ = 'Asia/Taipei';
const SETTINGS_KEY = 'class_credit_allocation_deadlines';
const NAV_ENABLED_KEY = 'class_credit_allocation_nav_enabled';

function parseSettingBool(setting, defaultValue) {
  if (!setting) return defaultValue;
  if (setting.valueBool !== null && setting.valueBool !== undefined) {
    return setting.valueBool === true;
  }
  return setting.value === 'true';
}

/** 學生導覽「課堂加分配置」是否顯示。未設定時預設開啟。 */
async function isNavEnabled() {
  const setting = await Settings.findOne({ where: { key: NAV_ENABLED_KEY } });
  return parseSettingBool(setting, true);
}

async function setNavEnabled(enabled) {
  const value = !!enabled;
  const [setting, created] = await Settings.findOrCreate({
    where: { key: NAV_ENABLED_KEY },
    defaults: { value: value.toString(), valueBool: value },
  });
  if (!created) {
    await setting.update({ value: value.toString(), valueBool: value });
  }
  return value;
}

function assertNavEnabled(enabled) {
  if (enabled) return;
  const err = new Error('課堂加分配置目前未開放');
  err.status = 403;
  err.code = 'CLASS_CREDIT_NAV_DISABLED';
  throw err;
}

function cleanStudentId(str) {
  if (!str) return null;
  return String(str).trim().toUpperCase().replace(/\s+/g, '');
}

function assertSemester(semester) {
  const range = SEMESTER_RANGES[semester];
  if (!range) {
    const err = new Error('不支援的學期');
    err.status = 400;
    err.code = 'UNSUPPORTED_SEMESTER';
    throw err;
  }
  return range;
}

async function readDeadlinesMap() {
  const row = await Settings.findOne({ where: { key: SETTINGS_KEY } });
  if (!row || !row.value) return {};
  try {
    const parsed = JSON.parse(row.value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (_) {
    return {};
  }
}

async function getDeadlineIso(semester) {
  const map = await readDeadlinesMap();
  const raw = map[semester];
  if (!raw) return null;
  const d = dayjs.tz(String(raw).slice(0, 10), TZ);
  if (!d.isValid()) return null;
  return d.format('YYYY-MM-DD');
}

/**
 * 截止日：該日 23:59:59 Asia/Taipei 前可配置
 */
function isPastDeadline(deadlineIso, now = new Date()) {
  if (!deadlineIso) return false;
  const end = dayjs.tz(`${deadlineIso} 23:59:59`, TZ);
  if (!end.isValid()) return false;
  return dayjs(now).tz(TZ).isAfter(end);
}

async function setDeadline(semester, deadlineDate) {
  assertSemester(semester);
  const map = await readDeadlinesMap();
  if (deadlineDate == null || deadlineDate === '') {
    delete map[semester];
  } else {
    const d = dayjs.tz(String(deadlineDate).slice(0, 10), TZ);
    if (!d.isValid()) {
      const err = new Error('截止日格式無效（需 YYYY-MM-DD）');
      err.status = 400;
      err.code = 'INVALID_DEADLINE';
      throw err;
    }
    map[semester] = d.format('YYYY-MM-DD');
  }

  const value = JSON.stringify(map);
  const [setting, created] = await Settings.findOrCreate({
    where: { key: SETTINGS_KEY },
    defaults: { value, valueBool: null },
  });
  if (!created) {
    await setting.update({ value, valueBool: null });
  }
  return {
    semester,
    deadline: map[semester] || null,
    deadlines: map,
  };
}

async function listDeadlines() {
  const map = await readDeadlinesMap();
  const semesters = Object.keys(SEMESTER_RANGES).sort();
  return {
    deadlines: map,
    rows: semesters.map((semester) => ({
      semester,
      deadline: map[semester] || null,
      locked: isPastDeadline(map[semester] || null),
      range: SEMESTER_RANGES[semester],
    })),
  };
}

/**
 * 全站累計（僅參考）：學期內已簽到，另加英文寫作工坊已出席。
 * 護照場次仍計入；到場不計點不計時數。
 */
async function computeSiteTotals(studentId, semesterRange, activityType = 'All') {
  const sid = cleanStudentId(studentId);
  const replacements = {
    studentId: sid,
    startDate: semesterRange.start,
    endDate: semesterRange.end,
  };
  let typeClause = '';
  if (activityType && activityType !== 'All') {
    typeClause = 'AND e.eventType = :activityType';
    replacements.activityType = activityType;
  }

  const rows = await sequelize.query(
    `SELECT e.eventType AS eventType,
            CASE WHEN e.date >= '${ENGLISH_TABLE_45_MIN_FROM}' THEN 1 ELSE 0 END AS et45,
            COUNT(r.id) AS count,
            SUM(CASE WHEN COALESCE(r.exclude_from_class_credit, 0) = 0 THEN 1 ELSE 0 END) AS creditCount
     FROM Reservations r
     INNER JOIN Events e ON r.eventId = e.id
     WHERE r.studentId = :studentId
       AND r.checkinStatus = '已簽到'
       AND e.date BETWEEN :startDate AND :endDate
       ${typeClause}
     GROUP BY e.eventType, et45`,
    { replacements, type: sequelize.QueryTypes.SELECT },
  );

  let totalHours = 0;
  let attendedCountTotal = 0;
  for (const row of rows) {
    const count = Number(row.count) || 0;
    const creditCount = Number(row.creditCount) || 0;
    attendedCountTotal += count;
    totalHours += creditCount * hoursForEventType(row.eventType, {
      use45MinEnglishTable: Number(row.et45) === 1,
    });
  }
  if (activityFilterIncludesEwl(activityType)) {
    const ewlRows = await listAttendedEwlCreditRows(sid, semesterRange);
    attendedCountTotal += ewlRows.length;
    totalHours += ewlRows.reduce((sum, row) => sum + Number(row.hours || 0), 0);
  }
  totalHours = roundHours(totalHours);
  return {
    siteTotalHours: totalHours,
    sitePointScore: hoursToPoints(totalHours),
    attendedCountTotal,
  };
}

/**
 * 可配置庫存：已簽到、未計入護照、且非到場不計點；另加寫作工坊已出席時數。
 */
async function computeEarnedInventory(studentId, semesterRange) {
  const sid = cleanStudentId(studentId);
  const rows = await sequelize.query(
    `SELECT e.eventType AS eventType,
            CASE WHEN e.date >= '${ENGLISH_TABLE_45_MIN_FROM}' THEN 1 ELSE 0 END AS et45,
            COUNT(r.id) AS count
     FROM Reservations r
     INNER JOIN Events e ON r.eventId = e.id
     WHERE r.studentId = :studentId
       AND r.checkinStatus = '已簽到'
       AND (r.counts_toward_passport = 0 OR r.counts_toward_passport IS NULL)
       AND (r.exclude_from_class_credit = 0 OR r.exclude_from_class_credit IS NULL)
       AND e.date BETWEEN :startDate AND :endDate
     GROUP BY e.eventType, et45`,
    {
      replacements: {
        studentId: sid,
        startDate: semesterRange.start,
        endDate: semesterRange.end,
      },
      type: sequelize.QueryTypes.SELECT,
    },
  );

  let earnedHours = 0;
  let earnedCheckinCount = 0;
  for (const row of rows) {
    const count = Number(row.count) || 0;
    earnedCheckinCount += count;
    earnedHours += count * hoursForEventType(row.eventType, {
      use45MinEnglishTable: Number(row.et45) === 1,
    });
  }
  const ewlRows = await listAttendedEwlCreditRows(sid, semesterRange);
  earnedCheckinCount += ewlRows.length;
  earnedHours += ewlRows.reduce((sum, row) => sum + Number(row.hours || 0), 0);
  earnedHours = roundHours(earnedHours);
  return {
    earnedHours,
    earnedPoints: hoursToPoints(earnedHours),
    earnedCheckinCount,
  };
}

function flagOn(value) {
  return value === true || value === 1 || value === '1';
}

/**
 * 單筆已簽到是否計入課堂時數。護照與到場不計點不計入，與 computeEarnedInventory 相同。
 */
function classifyCreditCheckin({
  eventType,
  eventDate,
  countsTowardPassport,
  excludeFromClassCredit,
}) {
  const rawHours = hoursForEventType(eventType, { eventDate });
  if (flagOn(countsTowardPassport)) {
    return {
      hours: 0,
      rawHours,
      creditStatus: 'passport',
      creditStatusLabel: '計入護照',
    };
  }
  if (flagOn(excludeFromClassCredit)) {
    return {
      hours: 0,
      rawHours,
      creditStatus: 'excluded',
      creditStatusLabel: '到場不計點',
    };
  }
  if (!(rawHours > 0)) {
    return {
      hours: 0,
      rawHours: 0,
      creditStatus: 'zero',
      creditStatusLabel: '不計時數',
    };
  }
  return {
    hours: rawHours,
    rawHours,
    creditStatus: 'counted',
    creditStatusLabel: '計入時數',
  };
}

function toIsoDate(value) {
  if (value == null || value === '') return '';
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const matched = String(value).trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return matched ? matched[1] : '';
}

function toClockTime(value) {
  if (value == null || value === '') return '';
  const matched = String(value).trim().match(/^(\d{1,2}:\d{2})/);
  return matched ? matched[1] : '';
}

function mapCreditCheckinRow(row) {
  const eventDate = toIsoDate(row.eventDate);
  const classified = classifyCreditCheckin({
    eventType: row.eventType,
    eventDate,
    countsTowardPassport: row.countsTowardPassport,
    excludeFromClassCredit: row.excludeFromClassCredit,
  });
  return {
    reservationId: row.reservationId,
    eventId: row.eventId,
    eventName: row.eventName || '（未命名活動）',
    eventDate,
    startTime: toClockTime(row.startTime),
    eventType: row.eventType || '',
    ...classified,
    points: hoursToPoints(classified.hours),
    rawPoints: hoursToPoints(classified.rawHours),
  };
}

function activityFilterIncludesEwl(activityType) {
  const type = String(activityType || 'All').trim();
  return !type || type === 'All' || type === 'EWL';
}

function parseMetaJson(value) {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function compareCreditRecords(a, b) {
  const dateCmp = String(b.eventDate || '').localeCompare(String(a.eventDate || ''));
  if (dateCmp) return dateCmp;
  const timeCmp = String(b.startTime || '').localeCompare(String(a.startTime || ''));
  if (timeCmp) return timeCmp;
  return String(b.reservationId).localeCompare(String(a.reservationId));
}

/**
 * 已出席的英文寫作工坊場次。時數來自開始／結束時間；未出席不列入。
 * reservationId 用 ewl: 前綴，避免與預約簽到列的數字 id 撞 key。
 */
function mapEwlCreditRow(row) {
  if (!row || String(row.activityType || '') !== 'EWL') return null;
  if (row.attendanceStatus !== 'attended') return null;
  const meta = parseMetaJson(row.metaJson);
  const eventDate = toIsoDate(meta.eventDate) || toIsoDate(row.participatedAt);
  const durationHours = hoursForEwlParticipation(meta);
  const counted = durationHours > 0;
  const hours = counted ? durationHours : 0;
  return {
    reservationId: `ewl:${row.id}`,
    eventId: row.eventId || null,
    eventName: meta.eventName || '英文寫作工坊',
    eventDate,
    startTime: toClockTime(meta.startTime),
    eventType: 'EWL',
    source: 'ewl',
    hours,
    rawHours: hours,
    creditStatus: counted ? 'counted' : 'zero',
    creditStatusLabel: counted ? '計入時數' : '不計時數',
    points: hoursToPoints(hours),
    rawPoints: hoursToPoints(hours),
  };
}

function collectEwlCreditRecords(rows, semesterRange) {
  const start = semesterRange?.start || '';
  const end = semesterRange?.end || '';
  if (!start || !end) return [];
  return (rows || [])
    .map((row) => mapEwlCreditRow(row))
    .filter((row) => row && row.eventDate >= start && row.eventDate <= end)
    .sort(compareCreditRecords);
}

async function listAttendedEwlCreditRows(studentId, semesterRange) {
  const sid = cleanStudentId(studentId);
  if (!sid || !semesterRange?.start || !semesterRange?.end) return [];
  const rows = await ActivityParticipation.findAll({
    where: {
      studentId: sid,
      activityType: 'EWL',
      attendanceStatus: 'attended',
    },
    order: [['id', 'ASC']],
  });
  return collectEwlCreditRecords(
    rows.map((row) => (row.toJSON ? row.toJSON() : row)),
    semesterRange,
  );
}

/** 本學期已簽到明細，供管理員對照時數來源。寫作工坊已出席一併列出。 */
async function listStudentCreditRecords(studentId, semesterRange) {
  const sid = cleanStudentId(studentId);
  const rows = await sequelize.query(
    `SELECT r.id AS reservationId,
            r.counts_toward_passport AS countsTowardPassport,
            r.exclude_from_class_credit AS excludeFromClassCredit,
            e.id AS eventId,
            e.name AS eventName,
            e.date AS eventDate,
            e.startTime AS startTime,
            e.eventType AS eventType
     FROM Reservations r
     INNER JOIN Events e ON r.eventId = e.id
     WHERE r.studentId = :studentId
       AND r.checkinStatus = '已簽到'
       AND e.date BETWEEN :startDate AND :endDate
     ORDER BY e.date DESC, e.startTime DESC, r.id DESC`,
    {
      replacements: {
        studentId: sid,
        startDate: semesterRange.start,
        endDate: semesterRange.end,
      },
      type: sequelize.QueryTypes.SELECT,
    },
  );
  const reservationRecords = rows.map(mapCreditCheckinRow);
  const ewlRecords = await listAttendedEwlCreditRows(sid, semesterRange);
  return [...reservationRecords, ...ewlRecords].sort(compareCreditRecords);
}

async function listStudentClasses(studentId, semester) {
  const sid = cleanStudentId(studentId);
  const memberships = await ClassMembership.findAll({
    where: { semester, studentId: sid },
    include: [{ model: Class, required: true, attributes: ['id', 'name', 'teacherName', 'semester'] }],
    order: [['classId', 'ASC']],
  });

  return memberships.map((m) => {
    const plain = m.toJSON ? m.toJSON() : m;
    const cls = plain.Class || {};
    return {
      classId: plain.classId,
      className: cls.name || `班級 #${plain.classId}`,
      teacherName: cls.teacherName || null,
      studentName: plain.studentName,
      department: plain.department || null,
    };
  });
}

async function loadAllocationRows(studentId, semester, transaction) {
  const sid = cleanStudentId(studentId);
  return ClassCreditAllocation.findAll({
    where: { semester, studentId: sid },
    transaction,
  });
}

/**
 * 單課：自動把全部可配置時數歸該班（即使截止後仍隨庫存同步）
 */
async function ensureAutoAllocationForSingleClass(studentId, semester, classes, earnedHours, transaction) {
  if (classes.length !== 1) return false;
  const sid = cleanStudentId(studentId);
  const classId = classes[0].classId;
  const hours = roundHours(earnedHours);

  const [row] = await ClassCreditAllocation.findOrCreate({
    where: { semester, studentId: sid, classId },
    defaults: { allocatedHours: hours },
    transaction,
  });
  if (Number(row.allocatedHours) !== hours) {
    await row.update({ allocatedHours: hours }, { transaction });
  }

  // 清除誤寫的其他班（理論上不應存在）
  await ClassCreditAllocation.destroy({
    where: {
      semester,
      studentId: sid,
      classId: { [Op.ne]: classId },
    },
    transaction,
  });
  return true;
}

function sumAllocatedHours(rows) {
  return roundHours(rows.reduce((sum, r) => sum + Number(r.allocatedHours || 0), 0));
}

async function loadAdjustmentRows(studentId, semester) {
  const sid = cleanStudentId(studentId);
  return ClassCreditAdjustment.findAll({
    where: { semester, studentId: sid },
    order: [['id', 'DESC']],
  });
}

function sumAdjustmentHours(rows, classId) {
  const filtered = rows.filter((r) => r.classId != null && Number(r.classId) === Number(classId));
  return roundSignedHours(filtered.reduce((sum, r) => sum + Number(r.hours || 0), 0));
}

function sumPoolAdjustmentHours(rows) {
  return roundSignedHours(
    rows.filter((r) => r.classId == null).reduce((sum, r) => sum + Number(r.hours || 0), 0),
  );
}

/** 簽到庫存 + 後台總時數增減。顯示用總時數不低於 0。 */
async function computeAllocatableHours(studentId, semester, semesterRange) {
  const inventory = await computeEarnedInventory(studentId, semesterRange);
  const adjustments = await loadAdjustmentRows(studentId, semester);
  const poolAdjustmentHours = sumPoolAdjustmentHours(adjustments);
  const earnedHours = roundHours(Math.max(0, inventory.earnedHours + poolAdjustmentHours));
  return {
    checkinHours: inventory.earnedHours,
    poolAdjustmentHours,
    earnedHours,
    earnedPoints: hoursToPoints(earnedHours),
    earnedCheckinCount: inventory.earnedCheckinCount,
  };
}

function serializeAdjustment(row, classNameById) {
  const plain = row.toJSON ? row.toJSON() : row;
  const hours = roundSignedHours(plain.hours);
  return {
    id: plain.id,
    semester: plain.semester,
    studentId: plain.studentId,
    classId: plain.classId,
    className: classNameById?.get(Number(plain.classId)) || null,
    hours,
    points: signedHoursToPoints(hours),
    scope: plain.classId == null ? 'pool' : 'class',
    note: plain.note,
    createdBy: plain.createdBy ?? null,
    createdAt: plain.createdAt,
  };
}

function resolveAllocationStatus({
  classCount,
  allocatedToThisClass,
  totalAllocated,
  locked,
  earnedHours = 0,
}) {
  if (classCount <= 1) {
    return {
      allocationStatus: 'auto',
      allocationStatusLabel: null,
    };
  }
  if (totalAllocated > 0 && allocatedToThisClass > 0) {
    return {
      allocationStatus: 'allocated',
      allocationStatusLabel: null,
    };
  }
  if (totalAllocated > 0 && allocatedToThisClass <= 0) {
    return {
      allocationStatus: 'allocated_elsewhere',
      allocationStatusLabel: '已配他班',
    };
  }
  // 沒有可分配時數時，不標「待配置／未配置」
  if (roundHours(earnedHours) <= 0) {
    return {
      allocationStatus: 'none',
      allocationStatusLabel: null,
    };
  }
  if (locked) {
    return {
      allocationStatus: 'unallocated',
      allocationStatusLabel: '未配置',
    };
  }
  return {
    allocationStatus: 'pending',
    allocationStatusLabel: '待配置',
  };
}

const PREVIEW_STUDENT_ID = 'EMICENTER';
const PREVIEW_SEMESTER = '115-1';

function isClassCreditPreviewStudent(studentId) {
  return cleanStudentId(studentId) === PREVIEW_STUDENT_ID;
}

function emptyClassCreditPreview(studentId, semester) {
  return {
    preview: true,
    semester,
    studentId,
    deadline: null,
    locked: false,
    canEdit: false,
    classCount: 0,
    autoAllocated: false,
    checkinHours: 0,
    poolAdjustmentHours: 0,
    earnedHours: 0,
    earnedPoints: 0,
    earnedCheckinCount: 0,
    allocatedHours: 0,
    allocatedPoints: 0,
    remainingHours: 0,
    remainingPoints: 0,
    siteTotalHours: 0,
    sitePointScore: 0,
    classes: [],
    records: [],
    adjustments: [],
  };
}

/**
 * EMICENTER 的畫面示範。數字寫在程式裡，不讀寫預約、簽到或課堂加分表。
 * 115-1 顯示多課可編輯；其他學期是空畫面。
 */
function previewClassCreditDashboard(studentId, semester, allocations) {
  const sid = cleanStudentId(studentId);
  const sem = String(semester || '').trim();
  if (sid !== PREVIEW_STUDENT_ID) {
    const err = new Error('這個帳號沒有課堂加分測試畫面');
    err.status = 404;
    err.code = 'PREVIEW_ONLY';
    throw err;
  }
  if (sem !== PREVIEW_SEMESTER) return emptyClassCreditPreview(sid, sem);

  const classes = [
    {
      classId: 9101,
      className: '英語簡報',
      teacherName: '王老師',
      allocatedHours: 1,
      adjustmentHours: 0.25,
    },
    {
      classId: 9102,
      className: '跨文化溝通',
      teacherName: '林老師',
      allocatedHours: 0,
      adjustmentHours: 0,
    },
  ];
  if (Array.isArray(allocations)) {
    const allowed = new Set(classes.map((row) => row.classId));
    const nextHours = new Map(classes.map((row) => [row.classId, row.allocatedHours]));
    allocations.forEach((item) => {
      const classId = Number(item.classId);
      if (!allowed.has(classId)) {
        const err = new Error('含有不屬於本學期的班級');
        err.status = 400;
        err.code = 'INVALID_CLASS';
        throw err;
      }
      nextHours.set(classId, roundHours(item.hours ?? item.allocatedHours ?? 0));
    });
    classes.forEach((row) => {
      row.allocatedHours = nextHours.get(row.classId);
    });
  }

  const records = [
    {
      reservationId: 'preview-et',
      eventName: 'English Table 示範',
      eventDate: '2026-10-08',
      startTime: '12:10',
      eventType: 'english_table',
      hours: 0.75,
      points: 1.5,
      rawPoints: 1.5,
      creditStatus: 'counted',
      creditStatusLabel: '計入時數',
    },
    {
      reservationId: 'preview-ewl',
      eventName: '英文寫作工坊示範',
      eventDate: '2026-10-22',
      startTime: '14:00',
      eventType: 'EWL',
      hours: 1,
      points: 2,
      rawPoints: 2,
      creditStatus: 'counted',
      creditStatusLabel: '計入時數',
    },
    {
      reservationId: 'preview-jt',
      eventName: 'Job Talk 示範',
      eventDate: '2026-11-05',
      startTime: '18:30',
      eventType: 'job_talk',
      hours: 0,
      points: 0,
      rawPoints: 2,
      creditStatus: 'passport',
      creditStatusLabel: '計入護照',
    },
    {
      reservationId: 'preview-if',
      eventName: '國際論壇示範',
      eventDate: '2026-11-19',
      startTime: '13:00',
      eventType: 'international_forum',
      hours: 0,
      points: 0,
      rawPoints: 2,
      creditStatus: 'excluded',
      creditStatusLabel: '到場不計點',
    },
  ];
  const checkinHours = 1.75;
  const poolAdjustmentHours = 0.5;
  const earnedHours = roundHours(checkinHours + poolAdjustmentHours);
  const totalAllocated = roundHours(classes.reduce((sum, row) => sum + row.allocatedHours, 0));
  if (Array.isArray(allocations) && totalAllocated > earnedHours + 0.05) {
    const err = new Error(
      `配置時數合計 ${totalAllocated} 超過可配置庫存 ${earnedHours}（已排除計入護照的簽到）`,
    );
    err.status = 400;
    err.code = 'OVER_ALLOCATION';
    throw err;
  }
  const combined = classes.map((row) => combineClassCredit(row.allocatedHours, row.adjustmentHours));
  const displayTotal = roundHours(combined.reduce((sum, item) => sum + item.displayHours, 0));
  const classAllocations = classes.map((row, index) => {
    const credit = combined[index];
    return {
      classId: row.classId,
      className: row.className,
      teacherName: row.teacherName,
      allocatedHours: credit.allocatedHours,
      allocatedPoints: hoursToPoints(credit.allocatedHours),
      adjustmentHours: credit.adjustmentHours,
      effectiveHours: credit.effectiveHours,
      displayHours: credit.displayHours,
      displayPoints: credit.displayPoints,
      ...resolveAllocationStatus({
        classCount: classes.length,
        allocatedToThisClass: credit.displayHours,
        totalAllocated: displayTotal,
        locked: false,
        earnedHours,
      }),
    };
  });
  const remainingHours = roundHours(Math.max(0, earnedHours - totalAllocated));
  const adjustments = [
    {
      id: 'preview-add',
      scope: 'pool',
      classId: null,
      className: null,
      hours: 0.75,
      points: 1.5,
      note: '補登 10/8 English Table 漏簽到',
      createdAt: '2026-11-02T02:15:00.000Z',
    },
    {
      id: 'preview-deduct',
      scope: 'pool',
      classId: null,
      className: null,
      hours: -0.25,
      points: -0.5,
      note: '11/19 國際論壇重複計入，改為到場不計點',
      createdAt: '2026-11-28T08:40:00.000Z',
    },
    {
      id: 'preview-class',
      scope: 'class',
      classId: 9101,
      className: '英語簡報',
      hours: 0.25,
      points: 0.5,
      note: '老師補登課堂表現',
      createdAt: '2026-12-01T01:20:00.000Z',
    },
  ];
  return {
    preview: true,
    semester: sem,
    studentId: sid,
    deadline: '2026-12-31',
    locked: false,
    canEdit: true,
    classCount: classes.length,
    autoAllocated: false,
    checkinHours,
    poolAdjustmentHours,
    earnedHours,
    earnedPoints: hoursToPoints(earnedHours),
    earnedCheckinCount: 2,
    allocatedHours: totalAllocated,
    allocatedPoints: hoursToPoints(totalAllocated),
    remainingHours,
    remainingPoints: hoursToPoints(remainingHours),
    siteTotalHours: 6,
    sitePointScore: hoursToPoints(6),
    classes: classAllocations,
    records,
    adjustments,
  };
}

/**
 * 學生配置總覽（含單課自動歸屬）
 */
async function getStudentAllocationDashboard(studentId, semester) {
  const range = assertSemester(semester);
  const sid = cleanStudentId(studentId);
  const classes = await listStudentClasses(sid, semester);
  const inventory = await computeAllocatableHours(sid, semester, range);
  const site = await computeSiteTotals(sid, range);
  const deadline = await getDeadlineIso(semester);
  const locked = isPastDeadline(deadline);
  const records = await listStudentCreditRecords(sid, range);

  await sequelize.transaction(async (transaction) => {
    await ensureAutoAllocationForSingleClass(
      sid,
      semester,
      classes,
      inventory.earnedHours,
      transaction,
    );
  });

  const rows = await loadAllocationRows(sid, semester);
  const adjustments = await loadAdjustmentRows(sid, semester);
  const byClassId = new Map(rows.map((r) => [r.classId, roundHours(r.allocatedHours)]));
  const totalAllocated = sumAllocatedHours(rows);
  const remainingHours = roundHours(Math.max(0, inventory.earnedHours - totalAllocated));
  const combinedByClass = classes.map((c) => combineClassCredit(
    byClassId.get(c.classId) || 0,
    sumAdjustmentHours(adjustments, c.classId),
  ));
  const displayTotal = roundHours(combinedByClass.reduce((sum, item) => sum + item.displayHours, 0));

  const classAllocations = classes.map((c, index) => {
    const combined = combinedByClass[index];
    const status = resolveAllocationStatus({
      classCount: classes.length,
      allocatedToThisClass: combined.displayHours,
      totalAllocated: displayTotal,
      locked,
      earnedHours: inventory.earnedHours,
    });
    return {
      ...c,
      allocatedHours: combined.allocatedHours,
      allocatedPoints: hoursToPoints(combined.allocatedHours),
      adjustmentHours: combined.adjustmentHours,
      effectiveHours: combined.effectiveHours,
      displayHours: combined.displayHours,
      displayPoints: combined.displayPoints,
      ...status,
    };
  });

  return {
    semester,
    studentId: sid,
    deadline,
    locked,
    canEdit: classes.length > 1 && !locked,
    classCount: classes.length,
    autoAllocated: classes.length === 1,
    checkinHours: inventory.checkinHours,
    poolAdjustmentHours: inventory.poolAdjustmentHours,
    earnedHours: inventory.earnedHours,
    earnedPoints: inventory.earnedPoints,
    earnedCheckinCount: inventory.earnedCheckinCount,
    allocatedHours: totalAllocated,
    allocatedPoints: hoursToPoints(totalAllocated),
    remainingHours,
    remainingPoints: hoursToPoints(remainingHours),
    siteTotalHours: site.siteTotalHours,
    sitePointScore: site.sitePointScore,
    classes: classAllocations,
    records,
  };
}

/**
 * 多課儲存配置；單課拒絕手動寫入（由自動歸屬處理）
 */
async function saveStudentAllocations(studentId, semester, allocations) {
  const range = assertSemester(semester);
  const sid = cleanStudentId(studentId);
  const deadline = await getDeadlineIso(semester);
  if (isPastDeadline(deadline)) {
    const err = new Error('已超過課堂加分配置截止日，無法再修改');
    err.status = 409;
    err.code = 'ALLOCATION_LOCKED';
    throw err;
  }

  const classes = await listStudentClasses(sid, semester);
  if (classes.length === 0) {
    const err = new Error('本學期名冊中找不到您的班級');
    err.status = 404;
    err.code = 'NO_CLASS_MEMBERSHIP';
    throw err;
  }
  if (classes.length === 1) {
    const err = new Error('本學期僅一門課，系統已自動歸屬，無需手動配置');
    err.status = 400;
    err.code = 'AUTO_ALLOCATION_ONLY';
    throw err;
  }

  const allowedIds = new Set(classes.map((c) => c.classId));
  if (!Array.isArray(allocations)) {
    const err = new Error('allocations 必須為陣列');
    err.status = 400;
    err.code = 'INVALID_ALLOCATIONS';
    throw err;
  }

  const normalized = [];
  const seen = new Set();
  for (const item of allocations) {
    const classId = Number(item.classId);
    const hours = roundHours(item.hours ?? item.allocatedHours ?? 0);
    if (!allowedIds.has(classId)) {
      const err = new Error(`班級 ${classId} 不在您的名冊中`);
      err.status = 400;
      err.code = 'CLASS_NOT_OWNED';
      throw err;
    }
    if (hours < 0) {
      const err = new Error('配置時數不可為負');
      err.status = 400;
      err.code = 'NEGATIVE_HOURS';
      throw err;
    }
    if (seen.has(classId)) {
      const err = new Error('同一班級不可重複配置');
      err.status = 400;
      err.code = 'DUPLICATE_CLASS';
      throw err;
    }
    seen.add(classId);
    normalized.push({ classId, hours });
  }

  for (const c of classes) {
    if (!seen.has(c.classId)) {
      normalized.push({ classId: c.classId, hours: 0 });
    }
  }

  const inventory = await computeAllocatableHours(sid, semester, range);
  const total = roundHours(normalized.reduce((s, x) => s + x.hours, 0));
  if (total > inventory.earnedHours + 0.05) {
    const err = new Error(
      `配置時數合計 ${total} 超過可配置庫存 ${inventory.earnedHours}（已排除計入護照的簽到）`,
    );
    err.status = 400;
    err.code = 'OVER_ALLOCATED';
    throw err;
  }

  await sequelize.transaction(async (transaction) => {
    for (const item of normalized) {
      if (item.hours <= 0) {
        await ClassCreditAllocation.destroy({
          where: { semester, studentId: sid, classId: item.classId },
          transaction,
        });
        continue;
      }
      const [row] = await ClassCreditAllocation.findOrCreate({
        where: { semester, studentId: sid, classId: item.classId },
        defaults: { allocatedHours: item.hours },
        transaction,
      });
      if (Number(row.allocatedHours) !== item.hours) {
        await row.update({ allocatedHours: item.hours }, { transaction });
      }
    }
  });

  return getStudentAllocationDashboard(sid, semester);
}

/**
 * 班級明細用：單一學生在該班的歸屬狀態
 */
async function getClassMemberCreditView(studentId, semester, classId, siteStats) {
  const range = assertSemester(semester);
  const sid = cleanStudentId(studentId);
  const classes = await listStudentClasses(sid, semester);
  const inventory = await computeAllocatableHours(sid, semester, range);
  const deadline = await getDeadlineIso(semester);
  const locked = isPastDeadline(deadline);

  if (classes.length === 1 && classes[0].classId === Number(classId)) {
    await sequelize.transaction(async (transaction) => {
      await ensureAutoAllocationForSingleClass(
        sid,
        semester,
        classes,
        inventory.earnedHours,
        transaction,
      );
    });
  }

  const rows = await loadAllocationRows(sid, semester);
  const adjustments = await loadAdjustmentRows(sid, semester);
  const thisRow = rows.find((r) => Number(r.classId) === Number(classId));
  const allocatedHours = thisRow ? roundHours(thisRow.allocatedHours) : 0;
  const combined = combineClassCredit(allocatedHours, sumAdjustmentHours(adjustments, classId));
  const displayTotal = roundHours(classes.reduce((sum, c) => {
    const row = rows.find((r) => Number(r.classId) === Number(c.classId));
    const item = combineClassCredit(
      row ? row.allocatedHours : 0,
      sumAdjustmentHours(adjustments, c.classId),
    );
    return sum + item.displayHours;
  }, 0));
  const status = resolveAllocationStatus({
    classCount: classes.length,
    allocatedToThisClass: combined.displayHours,
    totalAllocated: displayTotal,
    locked,
    earnedHours: inventory.earnedHours,
  });

  const siteTotalHours = siteStats?.totalHours != null
    ? roundHours(siteStats.totalHours)
    : (await computeSiteTotals(sid, range)).siteTotalHours;
  const sitePointScore = siteStats?.pointScore != null
    ? Number(siteStats.pointScore)
    : hoursToPoints(siteTotalHours);

  return {
    allocatedHours: combined.allocatedHours,
    allocatedPoints: hoursToPoints(combined.allocatedHours),
    adjustmentHours: combined.adjustmentHours,
    effectiveHours: combined.effectiveHours,
    siteTotalHours,
    sitePointScore,
    classCount: classes.length,
    deadline,
    locked,
    ...status,
    // 老師加分權威欄位：學生配置 + 後台調整，負值顯示為 0
    totalHours: combined.displayHours,
    pointScore: combined.displayPoints,
  };
}

function httpError(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

async function getAdminStudentCredit(studentId, semester) {
  const dashboard = await getStudentAllocationDashboard(studentId, semester);
  const adjustments = await loadAdjustmentRows(dashboard.studentId, semester);
  const classNameById = new Map((dashboard.classes || []).map((c) => [Number(c.classId), c.className]));
  return {
    ...dashboard,
    studentName: dashboard.classes?.[0]?.studentName || null,
    adjustments: adjustments.map((row) => serializeAdjustment(row, classNameById)),
  };
}

function resolveAdjustmentHours(hours, direction) {
  const raw = Number(hours);
  if (!Number.isFinite(raw)) {
    throw httpError(400, 'INVALID_HOURS', '請填寫時數');
  }
  const dir = String(direction || '').trim().toLowerCase();
  let signed;
  if (dir === 'deduct' || dir === 'decrease') {
    signed = -roundHours(Math.abs(raw));
  } else if (dir === 'add' || dir === 'increase') {
    signed = roundHours(Math.abs(raw));
  } else {
    signed = roundSignedHours(raw);
  }
  if (signed === 0) {
    throw httpError(400, 'INVALID_HOURS', '時數須大於 0');
  }
  if (Math.abs(signed) > 200) {
    throw httpError(400, 'HOURS_OUT_OF_RANGE', '單筆調整時數不可超過 200');
  }
  return signed;
}

async function syncSingleClassPool(studentId, semester) {
  const range = assertSemester(semester);
  const classes = await listStudentClasses(studentId, semester);
  const inventory = await computeAllocatableHours(studentId, semester, range);
  await sequelize.transaction(async (transaction) => {
    await ensureAutoAllocationForSingleClass(
      studentId,
      semester,
      classes,
      inventory.earnedHours,
      transaction,
    );
  });
}

async function createAdjustment({
  studentId, semester, hours, direction, note, createdBy,
}) {
  assertSemester(semester);
  const sid = cleanStudentId(studentId);
  if (!sid) throw httpError(400, 'INVALID_STUDENT_ID', '請填寫學號');

  const classes = await listStudentClasses(sid, semester);
  if (classes.length === 0) {
    throw httpError(400, 'CLASS_NOT_ON_ROSTER', '該學生本學期不在班級名冊');
  }

  const signedHours = resolveAdjustmentHours(hours, direction);

  const trimmedNote = String(note || '').trim();
  if (!trimmedNote) throw httpError(400, 'INVALID_NOTE', '請填寫調整原因');
  if (trimmedNote.length > 200) throw httpError(400, 'INVALID_NOTE', '原因不可超過 200 字');

  const row = await ClassCreditAdjustment.create({
    semester,
    studentId: sid,
    classId: null,
    hours: signedHours,
    note: trimmedNote,
    createdBy: createdBy || null,
  });

  await syncSingleClassPool(sid, semester);
  return serializeAdjustment(row, null);
}

async function notifyClassCreditAdjustment({
  studentId, semester, hours, note,
}) {
  const sid = cleanStudentId(studentId);
  const classes = await listStudentClasses(sid, semester);
  const memberships = await ClassMembership.findAll({
    where: { semester, studentId: sid },
    attributes: ['studentName', 'email'],
  });
  const emails = [];
  let studentName = classes[0]?.studentName || sid;
  memberships.forEach((row) => {
    const plain = row.toJSON ? row.toJSON() : row;
    if (plain.studentName) studentName = plain.studentName;
    if (plain.email) emails.push(String(plain.email).trim());
  });
  let email = pickRosterEmail(emails, '');
  if (!email) {
    const reservationEmails = await latestReservationEmails([sid]);
    email = pickRosterEmail([], reservationEmails.get(sid));
  }
  if (!email) return { queued: false, reason: 'no_email' };

  const range = SEMESTER_RANGES[semester];
  const inventory = range
    ? await computeAllocatableHours(sid, semester, range)
    : { earnedHours: 0, earnedPoints: 0 };
  const absHours = roundSignedHours(Math.abs(Number(hours) || 0));
  const direction = Number(hours) < 0 ? 'deduct' : 'add';
  const followUp = classCreditAdjustmentFollowUp({
    direction,
    classCount: classes.length,
    className: classes[0]?.className || '',
    allocationUrl: allocationPageUrl(),
  });

  const emailQueue = require('../utils/emailQueue');
  try {
    await emailQueue.enqueue('classCreditAdjustmentNotice', {
      studentName,
      studentId: sid,
      studentEmail: email,
      email,
      semester,
      directionLabelZh: direction === 'deduct' ? '扣除' : '增加',
      directionLabelEn: direction === 'deduct' ? 'deducted' : 'added',
      hours: String(absHours),
      points: String(signedHoursToPoints(absHours)),
      note: String(note || '').trim(),
      totalHours: String(inventory.earnedHours ?? 0),
      totalPoints: String(inventory.earnedPoints ?? 0),
      followUpZh: followUp.followUpZh,
      followUpEn: followUp.followUpEn,
    }, {
      requestId: `class-credit-adjustment:${sid}:${Date.now()}`,
      relatedEntityType: 'class_credit_adjustment',
      relatedEntityId: sid,
    });
    return { queued: true };
  } catch (err) {
    console.error('課堂加分調整通知加入佇列失敗:', err);
    return { queued: false, reason: 'queue_failed' };
  }
}

async function deleteAdjustment(id) {
  const row = await ClassCreditAdjustment.findByPk(id);
  if (!row) throw httpError(404, 'ADJUSTMENT_NOT_FOUND', '找不到這筆時數調整');
  const snapshot = serializeAdjustment(row, null);
  await row.destroy();
  if (snapshot.classId == null) {
    await syncSingleClassPool(snapshot.studentId, snapshot.semester);
  }
  return snapshot;
}

function allocationPageUrl() {
  const base = String(process.env.FRONTEND_URL || 'http://emieears-siwan.nsysu.edu.tw').replace(/\/$/, '');
  return `${base}/student/class-credit-allocation`;
}

function isEmailAddress(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
}

/**
 * send | single_class | no_hours | fully_allocated | no_email
 */
function classifyReminderCandidate({ classCount, earnedHours, allocatedHours, email }) {
  if (Number(classCount) <= 1) return 'single_class';
  const earned = roundHours(earnedHours);
  if (earned <= 0) return 'no_hours';
  const remaining = roundHours(Math.max(0, earned - roundHours(allocatedHours)));
  if (remaining <= 0) return 'fully_allocated';
  if (!isEmailAddress(email)) return 'no_email';
  return 'send';
}

async function assertReminderCanSend(semester) {
  assertSemester(semester);
  const navOn = await isNavEnabled();
  if (!navOn) {
    throw httpError(400, 'CLASS_CREDIT_NAV_DISABLED', '請先開啟學生端「課堂加分配置」入口，再寄送提醒');
  }
  const deadline = await getDeadlineIso(semester);
  if (!deadline) {
    throw httpError(400, 'DEADLINE_REQUIRED', '請先設定本學期配置截止日');
  }
  if (isPastDeadline(deadline)) {
    throw httpError(409, 'ALLOCATION_LOCKED', '已超過截止日，學生無法再分配');
  }
  return deadline;
}

async function listMultiClassRoster(semester) {
  const memberships = await ClassMembership.findAll({
    where: { semester },
    include: [{ model: Class, required: true, attributes: ['id', 'name'] }],
    order: [['studentId', 'ASC'], ['classId', 'ASC']],
  });
  const byStudent = new Map();
  for (const membership of memberships) {
    const plain = membership.toJSON ? membership.toJSON() : membership;
    const sid = cleanStudentId(plain.studentId);
    if (!sid) continue;
    if (!byStudent.has(sid)) {
      byStudent.set(sid, {
        studentId: sid,
        studentName: plain.studentName || sid,
        emails: [],
        classes: [],
      });
    }
    const entry = byStudent.get(sid);
    if (plain.studentName) entry.studentName = plain.studentName;
    if (plain.email) entry.emails.push(String(plain.email).trim());
    const cls = plain.Class || {};
    entry.classes.push(cls.name || `班級 #${plain.classId}`);
  }
  return [...byStudent.values()].filter((row) => row.classes.length > 1);
}

async function latestReservationEmails(studentIds) {
  if (!studentIds.length) return new Map();
  const rows = await sequelize.query(
    `SELECT r.studentId AS studentId, r.studentEmail AS studentEmail
     FROM Reservations r
     INNER JOIN (
       SELECT studentId, MAX(id) AS maxId
       FROM Reservations
       WHERE studentId IN (:studentIds)
         AND studentEmail IS NOT NULL
         AND studentEmail <> ''
       GROUP BY studentId
     ) latest ON r.id = latest.maxId`,
    {
      replacements: { studentIds },
      type: sequelize.QueryTypes.SELECT,
    },
  );
  const map = new Map();
  for (const row of rows) {
    map.set(cleanStudentId(row.studentId), String(row.studentEmail || '').trim());
  }
  return map;
}

function pickRosterEmail(emails, fallback) {
  const candidates = [...(emails || []), fallback].filter(Boolean);
  return candidates.find((value) => isEmailAddress(value)) || '';
}

async function buildAllocationReminderPreview(semester) {
  assertSemester(semester);
  const deadline = await getDeadlineIso(semester);
  const locked = isPastDeadline(deadline);
  const navOn = await isNavEnabled();
  const roster = await listMultiClassRoster(semester);
  const missingEmailIds = roster
    .filter((row) => !row.emails.some((value) => isEmailAddress(value)))
    .map((row) => row.studentId);
  const reservationEmails = await latestReservationEmails(missingEmailIds);

  const evaluated = [];
  for (let i = 0; i < roster.length; i += 8) {
    const chunk = roster.slice(i, i + 8);
    const part = await Promise.all(chunk.map(async (row) => {
      const inventory = await computeAllocatableHours(row.studentId, semester, SEMESTER_RANGES[semester]);
      const allocations = await loadAllocationRows(row.studentId, semester);
      const allocatedHours = sumAllocatedHours(allocations);
      const email = pickRosterEmail(row.emails, reservationEmails.get(row.studentId));
      const reason = classifyReminderCandidate({
        classCount: row.classes.length,
        earnedHours: inventory.earnedHours,
        allocatedHours,
        email,
      });
      const remainingHours = roundHours(Math.max(0, inventory.earnedHours - allocatedHours));
      return {
        studentId: row.studentId,
        studentName: row.studentName,
        email,
        classNames: row.classes.join('、'),
        remainingHours,
        remainingPoints: hoursToPoints(remainingHours),
        reason,
      };
    }));
    evaluated.push(...part);
  }

  const recipients = evaluated.filter((row) => row.reason === 'send');
  let blockCode = null;
  let blockMessage = null;
  if (!navOn) {
    blockCode = 'CLASS_CREDIT_NAV_DISABLED';
    blockMessage = '請先開啟學生端「課堂加分配置」入口，再寄送提醒';
  } else if (!deadline) {
    blockCode = 'DEADLINE_REQUIRED';
    blockMessage = '請先設定本學期配置截止日';
  } else if (locked) {
    blockCode = 'ALLOCATION_LOCKED';
    blockMessage = '已超過截止日，學生無法再分配';
  } else if (recipients.length === 0) {
    blockCode = 'NO_RECIPIENTS';
    blockMessage = '沒有需要提醒的學生';
  }

  return {
    semester,
    deadline,
    locked,
    navEnabled: navOn,
    canSend: !blockCode,
    blockCode,
    blockMessage,
    multiClassCount: roster.length,
    recipientCount: recipients.length,
    skippedNoHours: evaluated.filter((row) => row.reason === 'no_hours').length,
    skippedFullyAllocated: evaluated.filter((row) => row.reason === 'fully_allocated').length,
    skippedNoEmail: evaluated.filter((row) => row.reason === 'no_email').length,
    recipients,
  };
}

async function enqueueAllocationReminders(semester, { requestId } = {}) {
  const deadline = await assertReminderCanSend(semester);
  const preview = await buildAllocationReminderPreview(semester);
  if (preview.recipientCount === 0) {
    throw httpError(400, 'NO_RECIPIENTS', '沒有需要提醒的學生');
  }
  const emailQueue = require('../utils/emailQueue');
  const allocationUrl = allocationPageUrl();
  for (const row of preview.recipients) {
    await emailQueue.enqueue('classCreditAllocationReminder', {
      studentName: row.studentName,
      studentId: row.studentId,
      studentEmail: row.email,
      semester,
      deadline,
      remainingHours: row.remainingHours,
      remainingPoints: row.remainingPoints,
      classNames: row.classNames,
      allocationUrl,
    }, {
      requestId: requestId || undefined,
      relatedEntityType: 'class_credit_allocation',
      relatedEntityId: `${semester}:${row.studentId}`,
    });
  }
  return {
    semester,
    deadline,
    queued: preview.recipientCount,
    skippedNoHours: preview.skippedNoHours,
    skippedFullyAllocated: preview.skippedFullyAllocated,
    skippedNoEmail: preview.skippedNoEmail,
  };
}

module.exports = {
  SETTINGS_KEY,
  NAV_ENABLED_KEY,
  isNavEnabled,
  setNavEnabled,
  assertNavEnabled,
  cleanStudentId,
  getDeadlineIso,
  setDeadline,
  listDeadlines,
  isPastDeadline,
  computeSiteTotals,
  computeEarnedInventory,
  listStudentClasses,
  getStudentAllocationDashboard,
  isClassCreditPreviewStudent,
  previewClassCreditDashboard,
  saveStudentAllocations,
  getClassMemberCreditView,
  getAdminStudentCredit,
  createAdjustment,
  notifyClassCreditAdjustment,
  deleteAdjustment,
  hoursToPoints,
  roundHours,
  resolveAllocationStatus,
  classifyCreditCheckin,
  mapCreditCheckinRow,
  mapEwlCreditRow,
  collectEwlCreditRecords,
  listAttendedEwlCreditRows,
  resolveAdjustmentHours,
  classifyReminderCandidate,
  buildAllocationReminderPreview,
  enqueueAllocationReminders,
};
