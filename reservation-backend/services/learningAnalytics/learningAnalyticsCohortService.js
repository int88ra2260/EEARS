'use strict';

const { getCurrentSemester } = require('../../utils/semesterConstants');
const { resolveLatestSnapshotVersion } = require('../learningJourney/analytics/timelineReadService');
const { computeAdjustedGrowthEpisodes } = require('../learningJourney/analytics/lvaAnalyticsService');
const {
  parseBool,
  applyEvidenceQualityFilter,
} = require('./learningAnalyticsFilterUtils');
const { loadEnrollmentRosterScopedStudents } = require('./learningAnalyticsOverviewService');
const {
  accumulateCohortCoverage,
  aggregateGrowthByGroup,
  buildGroupGradeBreakdowns,
  buildParticipationComparison,
} = require('./learningAnalyticsCohortServiceHelpers');

const GROUP_FIELDS = {
  department: 'department',
  college: 'college',
  cohort: 'cohort',
  exposure_level: 'exposureLevel',
  baseline_level: 'baselineCefr',
};

const MAIN_SKILLS = ['listening', 'reading', 'speaking', 'writing'];

function narrowEnrollmentRoster(students, query = {}) {
  let result = students || [];
  if (query.college) {
    const college = String(query.college);
    result = result.filter((student) => String(student.college || '') === college);
  }
  if (query.department) {
    const department = String(query.department);
    result = result.filter((student) => String(student.department || '') === department);
  }
  if (query.exposure_level) {
    const level = String(query.exposure_level);
    result = result.filter((student) => String(student.exposureLevel || '') === level);
  }
  const hasExam = parseBool(query.has_valid_exam);
  if (hasExam !== undefined) {
    result = result.filter((student) => Boolean(student.hasValidExam) === hasExam);
  }
  const retest = parseBool(query.retest_flag);
  if (retest !== undefined) {
    result = result.filter((student) => Boolean(student.retestFlag) === retest);
  }
  const b2 = parseBool(query.is_b2plus);
  if (b2 !== undefined) {
    result = result.filter((student) => Boolean(student.isB2plus) === b2);
  }
  return applyEvidenceQualityFilter(result, query);
}

function gradeMapFromRoster(students) {
  const grades = new Map();
  for (const student of students || []) {
    const id = String(student.studentId || '').trim().toUpperCase();
    if (!id || grades.has(id)) continue;
    grades.set(id, student.grade);
  }
  return grades;
}

async function loadCohortPopulation(query = {}) {
  const snapshotVersion = query.snapshot_version || query.snapshotVersion || await resolveLatestSnapshotVersion();
  const semester = String(query.semester || query.semesterId || getCurrentSemester() || '').trim();
  const loaded = await loadEnrollmentRosterScopedStudents(
    { ...query, semester },
    snapshotVersion,
  );
  const students = narrowEnrollmentRoster(loaded.students, query);
  const allowedIds = new Set(students.map((student) => String(student.studentId || '').trim().toUpperCase()));
  const exams = (loaded.exams || []).filter((exam) => (
    allowedIds.has(String(exam.studentId || '').trim().toUpperCase())
  ));
  return {
    snapshotVersion,
    semesterId: loaded.meta?.semesterId || semester || null,
    population: 'enrollment_roster',
    note: loaded.meta?.note || '',
    students,
    exams,
  };
}

function mean(values) {
  const nums = values.map(Number).filter(Number.isFinite);
  if (!nums.length) return null;
  return Math.round((nums.reduce((sum, v) => sum + v, 0) / nums.length) * 100) / 100;
}

/**
 * 群體分析（描述性 + 成長區間彙總）
 */
async function getLearningAnalyticsCohorts(query = {}) {
  const groupByField = GROUP_FIELDS[query.group_by || query.groupBy] || 'department';
  const groupBy = groupByField;
  const population = await loadCohortPopulation(query);
  const { snapshotVersion, students, exams } = population;
  const studentById = new Map(students.map((student) => [student.studentId, student]));
  const growthExams = exams.map((exam) => {
    const plain = typeof exam?.get === 'function' ? exam.get({ plain: true }) : exam;
    return {
      ...plain,
      studentId: String(plain.studentId || '').trim().toUpperCase(),
    };
  });
  const growthEpisodes = computeAdjustedGrowthEpisodes(growthExams, studentById);
  const growthByGroup = aggregateGrowthByGroup(growthEpisodes, studentById, groupBy);

  const gradeComparison = groupBy === 'department' || groupBy === 'college';
  const gradeSemester = gradeComparison ? (population.semesterId || '') : '';
  const gradesByGroup = buildGroupGradeBreakdowns(
    students,
    groupBy,
    gradeComparison ? gradeMapFromRoster(students) : new Map(),
  );
  const groups = accumulateCohortCoverage(students, groupBy);

  const rows = Array.from(groups.values())
    .map((row) => {
      const growth = growthByGroup.get(row.groupKey) || {};
      return {
        ...row,
        withExamCount: row.withExamCount,
        withoutExamCount: row.students - row.withExamCount,
        b2plusRate: row.students ? Number((row.b2plusCount / row.students).toFixed(4)) : 0,
        retestRate: row.students ? Number((row.retestCount / row.students).toFixed(4)) : 0,
        avgResourceHours: row.students
          ? Number((row.totalResourceHours / row.students).toFixed(2))
          : 0,
        growthEpisodeCount: growth.growthEpisodeCount || 0,
        avgActualGseGrowth: growth.avgActualGseGrowth ?? null,
        avgAdjustedGseGrowth: growth.avgAdjustedGseGrowth ?? null,
        causalClaimAllowed: false,
        ...(gradeComparison ? { grades: gradesByGroup.get(row.groupKey) || [] } : {}),
      };
    })
    .sort((a, b) => b.students - a.students);

  const skillGrowthSummary = MAIN_SKILLS.map((skill) => {
    const skillEpisodes = growthEpisodes.filter((ep) => ep.skill === skill);
    return {
      skill,
      sampleSize: skillEpisodes.length,
      avgActualGseGrowth: mean(skillEpisodes.map((ep) => ep.actualGseGrowth)),
      avgAdjustedGseGrowth: mean(skillEpisodes.map((ep) => ep.adjustedGseGrowth)),
    };
  }).filter((row) => row.sampleSize > 0);

  return {
    snapshotVersion,
    groupBy,
    filters: query,
    totalStudents: students.length,
    totalGrowthEpisodes: growthEpisodes.length,
    semesterId: population.semesterId,
    population: population.population,
    gradeSemester: gradeSemester || null,
    rows,
    participationComparison: buildParticipationComparison(growthEpisodes, students),
    skillGrowthSummary,
    note: population.students.length
      ? `分母是 ${population.semesterId || '目前學期'} 在學名冊。英檢有沒有成績與 B2 對齊分析快照。名冊上沒有這份快照的人算沒有英檢成績。`
      : (population.note || '此學期尚無有效的學期在學名冊。'),
  };
}

module.exports = {
  getLearningAnalyticsCohorts,
  loadCohortPopulation,
  narrowEnrollmentRoster,
};
