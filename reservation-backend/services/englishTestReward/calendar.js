'use strict';

const { SEMESTER_ORDER, SEMESTER_RANGES } = require('../../../shared/semesterConfig');

function taipeiParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((part) => [part.type, part.value]));
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { year, month, day, iso };
}

function semesterOf(date = new Date()) {
  const parts = taipeiParts(date);
  for (const key of SEMESTER_ORDER) {
    const range = SEMESTER_RANGES[key];
    if (!range) continue;
    if (parts.iso >= range.start && parts.iso <= range.end) {
      const [academicYear, semester] = key.split('-');
      return { ...parts, academicYear, semester, semesterKey: key };
    }
  }
  return { ...parts, academicYear: null, semester: null, semesterKey: null };
}

/**
 * 要點：每年 5 月 1–31 日、10 月 1–31 日。
 * ENGLISH_TEST_REWARD_WINDOW=open|closed 可覆寫，供演練。
 */
function isApplicationWindowOpen(date = new Date(), env = process.env) {
  const flag = String(env.ENGLISH_TEST_REWARD_WINDOW || '').trim().toLowerCase();
  if (flag === 'open') return true;
  if (flag === 'closed') return false;
  const { month } = taipeiParts(date);
  return month === 5 || month === 10;
}

function isStudentPortalVisible(env = process.env) {
  return String(env.ENGLISH_TEST_REWARD_STUDENT_VISIBLE || '').trim().toLowerCase() === 'true';
}

module.exports = {
  taipeiParts,
  semesterOf,
  isApplicationWindowOpen,
  isStudentPortalVisible,
};
