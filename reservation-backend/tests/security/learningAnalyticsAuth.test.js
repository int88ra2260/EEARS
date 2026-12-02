'use strict';

const express = require('express');
const request = require('supertest');

jest.mock('../../middlewares/auth', () => {
  const P = {
    CAN_VIEW_LEARNING_ANALYTICS: 'can_view_learning_analytics',
    CAN_EXPORT_LEARNING_ANALYTICS: 'can_export_learning_analytics',
    CAN_MANAGE_LEARNING_ANALYTICS_SETTINGS: 'can_manage_learning_analytics_settings',
    CAN_MANAGE_ENGLISH_TEST_TRACKING: 'can_manage_english_test_tracking',
    CAN_RUN_LEARNING_ANALYTICS_MODEL: 'can_run_learning_analytics_model',
  };

  const authMiddleware = (req, res, next) => {
    const role = req.headers['x-user-role'];
    if (!role) return res.status(401).json({ error: 'unauthenticated' });
    req.user = { id: 1, role };
    req.requestId = 'test-req';
    next();
  };

  const requirePermission = (permission) => (req, res, next) => {
    const allow = String(req.headers['x-allow-permissions'] || '')
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);
    if (!allow.includes(permission)) {
      return res.status(403).json({ error: 'forbidden', permission });
    }
    return next();
  };

  return { authMiddleware, requirePermission, P };
});

jest.mock('../../controllers/learningAnalyticsController', () => ({
  getMeta: (_req, res) => res.json({ success: true, data: { ok: true } }),
  getOverview: (_req, res) => res.json({ success: true, data: { ok: true } }),
  getOverviewStudents: (_req, res) => res.json({ success: true, data: { ok: true } }),
  getStudentExplorer: (_req, res) => res.json({ success: true, data: { ok: true } }),
  getB1PlusWatch: (_req, res) => res.json({ success: true, data: { ok: true } }),
  getB1PlusExport: (_req, res) => res.status(200).send('xlsx'),
  getB1PlusPostExamDetail: (_req, res) => res.json({ success: true, data: { ok: true } }),
  getStudentExplorerExport: (_req, res) => res.status(200).send('xlsx'),
  listTrackingCohorts: (_req, res) => res.json({ success: true, data: { items: [] } }),
  createTrackingCohort: (_req, res) => res.status(201).json({ success: true, data: { id: 1 } }),
  getTrackingCohort: (_req, res) => res.json({ success: true, data: { cohort: { id: 1 } } }),
  deleteTrackingCohort: (_req, res) => res.json({ success: true, data: { deleted: true } }),
  getCohorts: (_req, res) => res.json({ success: true, data: { ok: true } }),
  getDepartmentRosterExport: (_req, res) => res.status(200).send('zip'),
  getOfferings: (_req, res) => res.json({ success: true, data: { ok: true } }),
  getOfferingDetail: (_req, res) => res.json({ success: true, data: { ok: true } }),
  getOfferingExport: (_req, res) => res.status(200).send('xlsx'),
  getResources: (_req, res) => res.json({ success: true, data: { ok: true } }),
  getSkills: (_req, res) => res.json({ success: true, data: { ok: true } }),
  getRawData: (_req, res) => res.json({ success: true, data: { ok: true } }),
  getExport: (_req, res) => res.status(200).send('xlsx'),
  requireStudentScope: (_req, _res, next) => next(),
  getStudentJourney: (_req, res) => res.json({ success: true, data: { ok: true } }),
  getSettings: (_req, res) => res.json({ success: true, data: { ok: true } }),
  putResourceSkillProfiles: (_req, res) => res.json({ success: true, data: { ok: true } }),
  postResetResourceSkillProfile: (_req, res) => res.json({ success: true, data: { ok: true } }),
  putFilterReferences: (_req, res) => res.json({ success: true, data: { ok: true } }),
  putLvaConfig: (_req, res) => res.json({ success: true, data: { ok: true } }),
  postResetLvaConfig: (_req, res) => res.json({ success: true, data: { ok: true } }),
  getInsights: (_req, res) => res.json({ success: true, data: { ok: true } }),
  getStudentRecommendations: (_req, res) => res.json({ success: true, data: { ok: true } }),
  listModelRuns: (_req, res) => res.json({ success: true, data: { ok: true } }),
  getModelRun: (_req, res) => res.json({ success: true, data: { ok: true } }),
  postModelRun: (_req, res) => res.json({ success: true, data: { ok: true } }),
  postPruneSnapshots: (_req, res) => res.json({ success: true, data: { ok: true } }),
  getKpiPolicies: (_req, res) => res.json({ success: true, data: { ok: true } }),
  getKpiPolicy: (_req, res) => res.json({ success: true, data: { ok: true } }),
  postKpiPolicy: (_req, res) => res.status(201).json({ success: true, data: { ok: true } }),
  postCloneKpiPolicy: (_req, res) => res.status(201).json({ success: true, data: { ok: true } }),
  putKpiPolicy: (_req, res) => res.json({ success: true, data: { ok: true } }),
  postArchiveKpiPolicy: (_req, res) => res.json({ success: true, data: { ok: true } }),
  postKpiReport: (_req, res) => res.json({ success: true, data: { ok: true } }),
  getKpiReportExport: (_req, res) => res.status(200).send('xlsx'),
  postKpiGaps: (_req, res) => res.json({ success: true, data: { ok: true } }),
  getKpiGapsExport: (_req, res) => res.status(200).send('xlsx'),
}));

const learningAnalyticsRouter = require('../../routes/learningAnalyticsRouter');
const { P } = require('../../middlewares/auth');

function createApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/admin/learning-analytics', learningAnalyticsRouter);
  return app;
}

describe('learning analytics API auth boundary', () => {
  it('unauthenticated overview returns 401', async () => {
    const app = createApp();
    const res = await request(app).get('/api/admin/learning-analytics/overview');
    expect(res.status).toBe(401);
  });

  it('authenticated without permission returns 403', async () => {
    const app = createApp();
    const res = await request(app)
      .get('/api/admin/learning-analytics/overview')
      .set('x-user-role', 'teacher')
      .set('x-allow-permissions', '');
    expect(res.status).toBe(403);
    expect(res.body.permission).toBe(P.CAN_VIEW_LEARNING_ANALYTICS);
  });

  it('authorized overview returns 200', async () => {
    const app = createApp();
    const res = await request(app)
      .get('/api/admin/learning-analytics/overview')
      .set('x-user-role', 'admin')
      .set('x-allow-permissions', P.CAN_VIEW_LEARNING_ANALYTICS);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('overview student list uses the same view permission', async () => {
    const app = createApp();
    const denied = await request(app)
      .get('/api/admin/learning-analytics/overview/students')
      .set('x-user-role', 'teacher')
      .set('x-allow-permissions', '');
    expect(denied.status).toBe(403);
    expect(denied.body.permission).toBe(P.CAN_VIEW_LEARNING_ANALYTICS);

    const allowed = await request(app)
      .get('/api/admin/learning-analytics/overview/students')
      .set('x-user-role', 'admin')
      .set('x-allow-permissions', P.CAN_VIEW_LEARNING_ANALYTICS);
    expect(allowed.status).toBe(200);
    expect(allowed.body.success).toBe(true);
  });

  it('export requires export permission', async () => {
    const app = createApp();
    const res = await request(app)
      .get('/api/admin/learning-analytics/export?format=xlsx&dataset=students')
      .set('x-user-role', 'teacher')
      .set('x-allow-permissions', P.CAN_VIEW_LEARNING_ANALYTICS);
    expect(res.status).toBe(403);
    expect(res.body.permission).toBe(P.CAN_EXPORT_LEARNING_ANALYTICS);
  });

  it('authorized export returns 200', async () => {
    const app = createApp();
    const res = await request(app)
      .get('/api/admin/learning-analytics/export?format=xlsx&dataset=students')
      .set('x-user-role', 'admin')
      .set('x-allow-permissions', P.CAN_EXPORT_LEARNING_ANALYTICS);
    expect(res.status).toBe(200);
  });

  it('snapshot prune requires manage learning journey permission', async () => {
    const app = createApp();
    const res = await request(app)
      .post('/api/admin/learning-analytics/snapshots/prune')
      .send({ dryRun: true })
      .set('x-user-role', 'teacher')
      .set('x-allow-permissions', P.CAN_VIEW_LEARNING_ANALYTICS);
    expect(res.status).toBe(403);
    expect(res.body.permission).toBe(P.CAN_MANAGE_ENGLISH_TEST_TRACKING);
  });

  it('authorized snapshot prune dry-run returns 200', async () => {
    const app = createApp();
    const res = await request(app)
      .post('/api/admin/learning-analytics/snapshots/prune')
      .send({ dryRun: true })
      .set('x-user-role', 'admin')
      .set('x-allow-permissions', P.CAN_MANAGE_ENGLISH_TEST_TRACKING);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('settings requires manage settings permission', async () => {
    const app = createApp();
    const res = await request(app)
      .get('/api/admin/learning-analytics/settings')
      .set('x-user-role', 'teacher')
      .set('x-allow-permissions', P.CAN_VIEW_LEARNING_ANALYTICS);
    expect(res.status).toBe(403);
    expect(res.body.permission).toBe(P.CAN_MANAGE_LEARNING_ANALYTICS_SETTINGS);
  });

  it('authorized settings returns 200', async () => {
    const app = createApp();
    const res = await request(app)
      .get('/api/admin/learning-analytics/settings')
      .set('x-user-role', 'admin')
      .set('x-allow-permissions', P.CAN_MANAGE_LEARNING_ANALYTICS_SETTINGS);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('resource skill profile update requires manage settings permission', async () => {
    const app = createApp();
    const res = await request(app)
      .put('/api/admin/learning-analytics/settings/resource-skill-profiles')
      .send({ profiles: [{ resourceKey: 'GE', weights: { listening: 0.2 } }] })
      .set('x-user-role', 'teacher')
      .set('x-allow-permissions', P.CAN_VIEW_LEARNING_ANALYTICS);
    expect(res.status).toBe(403);
    expect(res.body.permission).toBe(P.CAN_MANAGE_LEARNING_ANALYTICS_SETTINGS);
  });

  it('authorized resource skill profile update returns 200', async () => {
    const app = createApp();
    const res = await request(app)
      .put('/api/admin/learning-analytics/settings/resource-skill-profiles')
      .send({ profiles: [{ resourceKey: 'GE', weights: { listening: 0.2 } }] })
      .set('x-user-role', 'admin')
      .set('x-allow-permissions', P.CAN_MANAGE_LEARNING_ANALYTICS_SETTINGS);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('model run create requires run permission', async () => {
    const app = createApp();
    const res = await request(app)
      .post('/api/admin/learning-analytics/model-runs')
      .send({ filters: {} })
      .set('x-user-role', 'teacher')
      .set('x-allow-permissions', P.CAN_VIEW_LEARNING_ANALYTICS);
    expect(res.status).toBe(403);
    expect(res.body.permission).toBe(P.CAN_RUN_LEARNING_ANALYTICS_MODEL);
  });

  it('authorized model run create returns 200', async () => {
    const app = createApp();
    const res = await request(app)
      .post('/api/admin/learning-analytics/model-runs')
      .send({ filters: {} })
      .set('x-user-role', 'admin')
      .set('x-allow-permissions', P.CAN_RUN_LEARNING_ANALYTICS_MODEL);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('student explorer requires view permission', async () => {
    const app = createApp();
    const res = await request(app)
      .get('/api/admin/learning-analytics/student-explorer')
      .set('x-user-role', 'teacher')
      .set('x-allow-permissions', '');
    expect(res.status).toBe(403);
    expect(res.body.permission).toBe(P.CAN_VIEW_LEARNING_ANALYTICS);
  });

  it('authorized student explorer returns 200', async () => {
    const app = createApp();
    const res = await request(app)
      .get('/api/admin/learning-analytics/student-explorer')
      .set('x-user-role', 'admin')
      .set('x-allow-permissions', P.CAN_VIEW_LEARNING_ANALYTICS);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('student explorer export requires export permission', async () => {
    const app = createApp();
    const res = await request(app)
      .get('/api/admin/learning-analytics/student-explorer/export')
      .set('x-user-role', 'teacher')
      .set('x-allow-permissions', P.CAN_VIEW_LEARNING_ANALYTICS);
    expect(res.status).toBe(403);
    expect(res.body.permission).toBe(P.CAN_EXPORT_LEARNING_ANALYTICS);
  });

  it('authorized student explorer export returns 200', async () => {
    const app = createApp();
    const res = await request(app)
      .get('/api/admin/learning-analytics/student-explorer/export')
      .set('x-user-role', 'admin')
      .set('x-allow-permissions', P.CAN_EXPORT_LEARNING_ANALYTICS);
    expect(res.status).toBe(200);
  });

  it('department roster export requires export permission', async () => {
    const app = createApp();
    const denied = await request(app)
      .get('/api/admin/learning-analytics/cohorts/export')
      .set('x-user-role', 'teacher')
      .set('x-allow-permissions', P.CAN_VIEW_LEARNING_ANALYTICS);
    expect(denied.status).toBe(403);
    expect(denied.body.permission).toBe(P.CAN_EXPORT_LEARNING_ANALYTICS);

    const allowed = await request(app)
      .post('/api/admin/learning-analytics/cohorts/export')
      .set('x-user-role', 'admin')
      .set('x-allow-permissions', P.CAN_EXPORT_LEARNING_ANALYTICS)
      .send({ studentIds: ['S100'] });
    expect(allowed.status).toBe(200);
  });

  it('b1-plus export requires export permission', async () => {
    const app = createApp();
    const res = await request(app)
      .get('/api/admin/learning-analytics/b1-plus/export')
      .set('x-user-role', 'teacher')
      .set('x-allow-permissions', P.CAN_VIEW_LEARNING_ANALYTICS);
    expect(res.status).toBe(403);
    expect(res.body.permission).toBe(P.CAN_EXPORT_LEARNING_ANALYTICS);
  });

  it('authorized b1-plus export returns 200', async () => {
    const app = createApp();
    const res = await request(app)
      .post('/api/admin/learning-analytics/b1-plus/export')
      .set('x-user-role', 'admin')
      .set('x-allow-permissions', P.CAN_EXPORT_LEARNING_ANALYTICS)
      .send({ studentIds: ['S100'] });
    expect(res.status).toBe(200);
  });

  it('tracking cohort list requires view permission', async () => {
    const app = createApp();
    const res = await request(app)
      .get('/api/admin/learning-analytics/tracking-cohorts')
      .set('x-user-role', 'teacher')
      .set('x-allow-permissions', '');
    expect(res.status).toBe(403);
    expect(res.body.permission).toBe(P.CAN_VIEW_LEARNING_ANALYTICS);
  });

  it('authorized tracking cohort create returns 201', async () => {
    const app = createApp();
    const res = await request(app)
      .post('/api/admin/learning-analytics/tracking-cohorts')
      .send({ name: '114 中高級' })
      .set('x-user-role', 'admin')
      .set('x-allow-permissions', P.CAN_VIEW_LEARNING_ANALYTICS);
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
  });

  it('unauthenticated tracking cohort detail returns 401', async () => {
    const app = createApp();
    const res = await request(app).get('/api/admin/learning-analytics/tracking-cohorts/1');
    expect(res.status).toBe(401);
  });

  it('b1 plus watch requires view permission', async () => {
    const app = createApp();
    const res = await request(app)
      .get('/api/admin/learning-analytics/b1-plus')
      .set('x-user-role', 'teacher')
      .set('x-allow-permissions', '');
    expect(res.status).toBe(403);
    expect(res.body.permission).toBe(P.CAN_VIEW_LEARNING_ANALYTICS);
  });

  it('authorized b1 plus watch returns 200', async () => {
    const app = createApp();
    const res = await request(app)
      .get('/api/admin/learning-analytics/b1-plus')
      .set('x-user-role', 'admin')
      .set('x-allow-permissions', P.CAN_VIEW_LEARNING_ANALYTICS);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('unauthenticated student explorer returns 401', async () => {
    const app = createApp();
    const res = await request(app).get('/api/admin/learning-analytics/student-explorer');
    expect(res.status).toBe(401);
  });

  it('kpi policies list requires view permission', async () => {
    const app = createApp();
    const res = await request(app)
      .get('/api/admin/learning-analytics/kpi/policies')
      .set('x-user-role', 'teacher')
      .set('x-allow-permissions', '');
    expect(res.status).toBe(403);
    expect(res.body.permission).toBe(P.CAN_VIEW_LEARNING_ANALYTICS);
  });

  it('authorized kpi policies list returns 200', async () => {
    const app = createApp();
    const res = await request(app)
      .get('/api/admin/learning-analytics/kpi/policies')
      .set('x-user-role', 'admin')
      .set('x-allow-permissions', P.CAN_VIEW_LEARNING_ANALYTICS);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('kpi policy create requires manage settings permission', async () => {
    const app = createApp();
    const res = await request(app)
      .post('/api/admin/learning-analytics/kpi/policies')
      .send({ name: 'test' })
      .set('x-user-role', 'teacher')
      .set('x-allow-permissions', P.CAN_VIEW_LEARNING_ANALYTICS);
    expect(res.status).toBe(403);
    expect(res.body.permission).toBe(P.CAN_MANAGE_LEARNING_ANALYTICS_SETTINGS);
  });

  it('kpi report export requires export permission', async () => {
    const app = createApp();
    const res = await request(app)
      .get('/api/admin/learning-analytics/kpi/report/export')
      .set('x-user-role', 'teacher')
      .set('x-allow-permissions', P.CAN_VIEW_LEARNING_ANALYTICS);
    expect(res.status).toBe(403);
    expect(res.body.permission).toBe(P.CAN_EXPORT_LEARNING_ANALYTICS);
  });

  it('carried student list uses POST and still requires export permission', async () => {
    const app = createApp();
    const denied = await request(app)
      .post('/api/admin/learning-analytics/export')
      .send({ format: 'xlsx', dataset: 'students', studentIds: ['B001'] })
      .set('x-user-role', 'teacher')
      .set('x-allow-permissions', P.CAN_VIEW_LEARNING_ANALYTICS);
    expect(denied.status).toBe(403);
    expect(denied.body.permission).toBe(P.CAN_EXPORT_LEARNING_ANALYTICS);

    const allowed = await request(app)
      .post('/api/admin/learning-analytics/skills')
      .send({ studentIds: ['B001'] })
      .set('x-user-role', 'admin')
      .set('x-allow-permissions', P.CAN_VIEW_LEARNING_ANALYTICS);
    expect(allowed.status).toBe(200);
  });
});
