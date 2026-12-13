'use strict';

const express = require('express');
const request = require('supertest');

jest.mock('../../middlewares/auth', () => ({
  authMiddleware: (req, res, next) => {
    const role = req.headers['x-user-role'];
    if (!role) return res.status(401).json({ success: false, code: 'UNAUTHENTICATED' });
    req.user = {
      id: 1,
      role,
      teacherLevel: req.headers['x-teacher-level'] || null,
      staffLevel: req.headers['x-staff-level'] || null,
    };
    return next();
  },
}));

jest.mock('../../services/proficiencySurvey/surveyService', () => ({
  SurveyError: class SurveyError extends Error {
    constructor(status, code, message) {
      super(message);
      this.status = status;
      this.code = code;
    }
  },
  listSurveys: jest.fn(async () => ({ items: [] })),
  createSurvey: jest.fn(async (access) => {
    if (!access.manage) {
      const error = new Error('只有中心可以做這項操作');
      error.status = 403;
      error.code = 'FORBIDDEN';
      throw error;
    }
    return { id: 1 };
  }),
  ingestMember: jest.fn(async (access) => {
    if (!access.manage) {
      const error = new Error('只有中心可以做這項操作');
      error.status = 403;
      error.code = 'FORBIDDEN';
      throw error;
    }
    return { member: { status: 'confirmed_score' } };
  }),
  ensureUploadDir: jest.fn(),
  storedFileName: jest.fn(() => null),
  ALLOWED_EXT: new Set(['.pdf']),
  ALLOWED_MIME: new Set(['application/pdf']),
  MAX_FILES: 3,
  UPLOAD_DIR: 'private/proficiency-surveys',
}));

const { router } = require('../../routes/proficiencySurveyRouter');

function app() {
  const server = express();
  server.use(express.json());
  server.use('/api/admin/proficiency-surveys', router);
  return server;
}

describe('proficiency survey auth', () => {
  it('rejects a signed-out request', async () => {
    const res = await request(app()).get('/api/admin/proficiency-surveys');
    expect(res.status).toBe(401);
  });

  it('rejects a teacher who cannot manage or review the survey', async () => {
    const res = await request(app())
      .get('/api/admin/proficiency-surveys')
      .set('x-user-role', 'teacher')
      .set('x-teacher-level', 'regular');
    expect(res.status).toBe(403);
  });

  it('allows the center admin and a department reviewer', async () => {
    const admin = await request(app())
      .get('/api/admin/proficiency-surveys')
      .set('x-user-role', 'admin');
    expect(admin.status).toBe(200);

    const reviewer = await request(app())
      .get('/api/admin/proficiency-surveys')
      .set('x-user-role', 'office_staff')
      .set('x-staff-level', 'survey_reviewer');
    expect(reviewer.status).toBe(200);
  });

  it('does not let a department reviewer create a survey', async () => {
    const res = await request(app())
      .post('/api/admin/proficiency-surveys')
      .set('x-user-role', 'office_staff')
      .set('x-staff-level', 'survey_reviewer')
      .send({
        semesterId: '115-2',
        studentStart: '2027-03-01',
        studentEnd: '2027-03-31',
        reviewEnd: '2027-04-09',
      });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('does not let a department reviewer ingest a score', async () => {
    const res = await request(app())
      .post('/api/admin/proficiency-surveys/2/members/1/ingest')
      .set('x-user-role', 'office_staff')
      .set('x-staff-level', 'survey_reviewer');
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('lets the center call ingest', async () => {
    const res = await request(app())
      .post('/api/admin/proficiency-surveys/2/members/1/ingest')
      .set('x-user-role', 'admin');
    expect(res.status).toBe(200);
    expect(res.body.data.member.status).toBe('confirmed_score');
  });
});
