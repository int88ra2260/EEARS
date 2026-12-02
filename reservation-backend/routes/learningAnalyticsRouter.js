'use strict';

const express = require('express');
const { authMiddleware, requirePermission, P } = require('../middlewares/auth');
const controller = require('../controllers/learningAnalyticsController');

const router = express.Router();

const ljView = [
  authMiddleware,
  requirePermission(P.CAN_VIEW_LEARNING_ANALYTICS),
];

const ljExport = [
  authMiddleware,
  requirePermission(P.CAN_EXPORT_LEARNING_ANALYTICS),
];

const ljManage = [
  authMiddleware,
  requirePermission(P.CAN_MANAGE_ENGLISH_TEST_TRACKING, '需要管理英語學習歷程權限'),
];

const ljModelRun = [
  authMiddleware,
  requirePermission(P.CAN_RUN_LEARNING_ANALYTICS_MODEL, '需要執行學習成效分析模型權限'),
];

const ljSettings = [
  authMiddleware,
  requirePermission(P.CAN_MANAGE_LEARNING_ANALYTICS_SETTINGS),
];

router.get('/meta', ...ljView, controller.getMeta);
router.get('/settings', ...ljSettings, controller.getSettings);
router.put('/settings/resource-skill-profiles', ...ljSettings, controller.putResourceSkillProfiles);
router.post('/settings/resource-skill-profiles/:resourceKey/reset', ...ljSettings, controller.postResetResourceSkillProfile);
router.put('/settings/filter-references/:refType', ...ljSettings, controller.putFilterReferences);
router.put('/settings/lva-config', ...ljSettings, controller.putLvaConfig);
router.post('/settings/lva-config/reset', ...ljSettings, controller.postResetLvaConfig);
router.get('/overview', ...ljView, controller.getOverview);
router.post('/overview', ...ljView, controller.getOverview);
router.get('/overview/students', ...ljView, controller.getOverviewStudents);
router.post('/overview/students', ...ljView, controller.getOverviewStudents);
router.get('/student-explorer', ...ljView, controller.getStudentExplorer);
router.post('/student-explorer', ...ljView, controller.getStudentExplorer);
router.get('/b1-plus', ...ljView, controller.getB1PlusWatch);
router.post('/b1-plus', ...ljView, controller.getB1PlusWatch);
router.get('/b1-plus/export', ...ljExport, controller.getB1PlusExport);
router.post('/b1-plus/export', ...ljExport, controller.getB1PlusExport);
router.get('/b1-plus/students/:studentId/post-exam-detail', ...ljView, controller.getB1PlusPostExamDetail);
router.get('/student-explorer/export', ...ljExport, controller.getStudentExplorerExport);
router.post('/student-explorer/export', ...ljExport, controller.getStudentExplorerExport);
router.get('/tracking-cohorts', ...ljView, controller.listTrackingCohorts);
router.post('/tracking-cohorts', ...ljView, controller.createTrackingCohort);
router.get('/tracking-cohorts/:id', ...ljView, controller.getTrackingCohort);
router.delete('/tracking-cohorts/:id', ...ljView, controller.deleteTrackingCohort);
router.get('/cohorts', ...ljView, controller.getCohorts);
router.post('/cohorts', ...ljView, controller.getCohorts);
router.get('/cohorts/export', ...ljExport, controller.getDepartmentRosterExport);
router.post('/cohorts/export', ...ljExport, controller.getDepartmentRosterExport);
router.get('/offerings', ...ljView, controller.getOfferings);
router.post('/offerings', ...ljView, controller.getOfferings);
router.get('/offerings/detail', ...ljView, controller.getOfferingDetail);
router.post('/offerings/detail', ...ljView, controller.getOfferingDetail);
router.get('/offerings/export', ...ljExport, controller.getOfferingExport);
router.post('/offerings/export', ...ljExport, controller.getOfferingExport);
router.get('/resources', ...ljView, controller.getResources);
router.post('/resources', ...ljView, controller.getResources);
router.get('/skills', ...ljView, controller.getSkills);
router.post('/skills', ...ljView, controller.getSkills);
router.get('/insights', ...ljView, controller.getInsights);
router.post('/insights', ...ljView, controller.getInsights);
router.get('/students/:studentId/recommendations', ...ljView, controller.requireStudentScope, controller.getStudentRecommendations);
router.get('/model-runs', ...ljView, controller.listModelRuns);
router.get('/model-runs/:id', ...ljView, controller.getModelRun);
router.post('/model-runs', ...ljModelRun, controller.postModelRun);
router.get('/students/:studentId/journey', ...ljView, controller.requireStudentScope, controller.getStudentJourney);
router.get('/raw-data', ...ljView, controller.getRawData);
router.post('/raw-data', ...ljView, controller.getRawData);
router.get('/export', ...ljExport, controller.getExport);
router.post('/export', ...ljExport, controller.getExport);
router.post('/snapshots/prune', ...ljManage, controller.postPruneSnapshots);

router.get('/kpi/policies', ...ljView, controller.getKpiPolicies);
router.get('/kpi/policies/:id', ...ljView, controller.getKpiPolicy);
router.post('/kpi/policies', ...ljSettings, controller.postKpiPolicy);
router.post('/kpi/policies/:id/clone', ...ljSettings, controller.postCloneKpiPolicy);
router.put('/kpi/policies/:id', ...ljSettings, controller.putKpiPolicy);
router.post('/kpi/policies/:id/archive', ...ljSettings, controller.postArchiveKpiPolicy);
router.post('/kpi/report', ...ljView, controller.postKpiReport);
router.get('/kpi/report/export', ...ljExport, controller.getKpiReportExport);
router.post('/kpi/report/export', ...ljExport, controller.getKpiReportExport);
router.post('/kpi/gaps', ...ljView, controller.postKpiGaps);
router.get('/kpi/gaps/export', ...ljExport, controller.getKpiGapsExport);
router.post('/kpi/gaps/export', ...ljExport, controller.getKpiGapsExport);

module.exports = router;
