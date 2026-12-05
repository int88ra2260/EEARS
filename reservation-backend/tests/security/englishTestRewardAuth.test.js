'use strict';

const express = require('express');
const request = require('supertest');

jest.mock('../../services/englishTestReward/rewardService', () => ({
  isStudentPortalVisible: jest.fn(() => false),
  ensureUploadDir: jest.fn(),
  storedFileName: jest.fn(() => 'stored.pdf'),
  unlinkStored: jest.fn(),
  UPLOAD_DIR: 'private',
  ALLOWED_EXT: new Set(['.pdf', '.jpg', '.jpeg', '.png', '.webp']),
  listRecords: jest.fn(async () => ({ items: [], page: 1, pageSize: 20, total: 0 })),
  templateBuffer: jest.fn(() => Buffer.from('xlsx')),
}));

jest.mock('../../middlewares/studentAuth', () => {
  const actual = jest.requireActual('../../middlewares/studentAuth');
  return {
    ...actual,
    studentAuthMiddleware: (req, res, next) => {
      const studentId = req.headers['x-test-student'];
      if (!studentId) {
        return res.status(401).json({ success: false, code: 'STUDENT_AUTH_REQUIRED', message: '請先登入學生帳號' });
      }
      req.studentAccount = {
        studentId,
        name: '測試生',
        email: 'student@example.com',
        emailVerifiedAt: req.headers['x-test-email-verified'] === 'yes' ? new Date('2026-11-01T00:00:00.000Z') : null,
      };
      return next();
    },
  };
});

jest.mock('../../middlewares/auth', () => {
  const actual = jest.requireActual('../../middlewares/auth');
  const { buildAccessProfile } = jest.requireActual('../../auth/accessProfile');
  const authMiddleware = (req, res, next) => {
    const role = req.headers['x-test-role'];
    if (!role) return res.status(401).json({ success: false, code: 'AUTH_REQUIRED' });
    req.user = {
      id: 7,
      role,
      staffLevel: req.headers['x-test-staff-level'] || null,
      teacherLevel: req.headers['x-test-teacher-level'] || null,
    };
    req.accessProfile = buildAccessProfile(req.user);
    return next();
  };
  return { ...actual, authMiddleware };
});

const { studentRouter, adminRouter } = require('../../routes/englishTestRewardRouter');
const { errorHandler } = require('../../middlewares/errorHandler');
const rewardService = require('../../services/englishTestReward/rewardService');

const app = express();
app.use(express.json());
app.use('/api/student/english-test-rewards', studentRouter);
app.use('/api/admin/english-test-rewards', adminRouter);
app.use(errorHandler);

describe('english test reward auth', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    rewardService.isStudentPortalVisible.mockReturnValue(false);
  });

  it('keeps the student portal flag visible without login', async () => {
    const res = await request(app).get('/api/student/english-test-rewards/portal');
    expect(res.status).toBe(200);
    expect(res.body.data.visible).toBe(false);
  });

  it('rejects a student list when the portal is hidden', async () => {
    const res = await request(app)
      .get('/api/student/english-test-rewards')
      .set('x-test-student', 'B1090001')
      .set('x-test-email-verified', 'yes');
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('PORTAL_UNAVAILABLE');
    expect(rewardService.listRecords).not.toHaveBeenCalled();
  });

  it('requires a verified student when the portal is open', async () => {
    rewardService.isStudentPortalVisible.mockReturnValue(true);
    const anonymous = await request(app).get('/api/student/english-test-rewards');
    expect(anonymous.status).toBe(401);

    const unverified = await request(app)
      .get('/api/student/english-test-rewards')
      .set('x-test-student', 'B1090001');
    expect(unverified.status).toBe(403);
    expect(unverified.body.code).toBe('EMAIL_ACTIVATION_REQUIRED');

    const ok = await request(app)
      .get('/api/student/english-test-rewards')
      .set('x-test-student', 'B1090001')
      .set('x-test-email-verified', 'yes');
    expect(ok.status).toBe(200);
    expect(rewardService.listRecords).toHaveBeenCalled();
  });

  it('requires staff login and the reward permission', async () => {
    const anonymous = await request(app).get('/api/admin/english-test-rewards');
    expect(anonymous.status).toBe(401);

    const eventLead = await request(app)
      .get('/api/admin/english-test-rewards')
      .set('x-test-role', 'office_staff')
      .set('x-test-staff-level', 'event_lead');
    expect(eventLead.status).toBe(403);

    const bestepLead = await request(app)
      .get('/api/admin/english-test-rewards')
      .set('x-test-role', 'office_staff')
      .set('x-test-staff-level', 'bestep_lead');
    expect(bestepLead.status).toBe(200);
    expect(rewardService.listRecords).toHaveBeenCalled();
  });
});
