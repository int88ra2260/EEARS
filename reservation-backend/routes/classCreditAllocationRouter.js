'use strict';

const express = require('express');
const {
  createSimpleRateLimit,
  elpStudentKey,
  requireCaptchaIfEnabled,
  normalizePublicLookupInput,
  requireLookupMinimumFields,
  publicLookupAudit,
} = require('../middlewares/publicAccessGuard');
const classCreditAllocationService = require('../services/classCreditAllocationService');
const auditLogService = require('../services/auditLogService');
const { getCurrentSemester } = require('../utils/semesterConstants');
const { studentAuthMiddleware, bindStudentIdentity } = require('../middlewares/studentAuth');

const router = express.Router();

const rateLimit = createSimpleRateLimit({
  windowMs: Number(process.env.CLASS_CREDIT_RATE_LIMIT_WINDOW_MS) || 10 * 60 * 1000,
  max: Number(process.env.CLASS_CREDIT_RATE_LIMIT_MAX) || 60,
  message: '查詢過於頻繁，請稍後再試',
  keyFn: elpStudentKey,
});

const publicGuards = [
  studentAuthMiddleware,
  rateLimit,
  requireCaptchaIfEnabled,
  normalizePublicLookupInput,
  bindStudentIdentity(),
  requireLookupMinimumFields({ requireStudentId: true, requireName: true, requireEmail: true }),
];

router.get('/class-credit-allocation/nav-enabled', async (req, res, next) => {
  try {
    const enabled = await classCreditAllocationService.isNavEnabled();
    return res.json({ enabled });
  } catch (err) {
    return next(err);
  }
});

router.get('/class-credit-allocation', ...publicGuards, async (req, res, next) => {
  try {
    await classCreditAllocationService.assertNavEnabled(
      await classCreditAllocationService.isNavEnabled(),
    );
    const { studentId, studentName, studentEmail } = req.query;
    const semester = String(req.query.semester || getCurrentSemester() || '').trim();
    if (!semester) {
      return res.status(400).json({
        success: false,
        code: 'SEMESTER_REQUIRED',
        message: '請指定學期',
      });
    }

    const data = classCreditAllocationService.isClassCreditPreviewStudent(studentId)
      ? classCreditAllocationService.previewClassCreditDashboard(studentId, semester)
      : await classCreditAllocationService.getStudentAllocationDashboard(studentId, semester);

    if (!data.preview) publicLookupAudit(req, {
      action: 'class_credit_allocation_read',
      entityType: 'ClassCreditAllocation',
      entityId: 'public_lookup',
      found: true,
      payload: { studentId, studentName, studentEmail, semester },
    });

    return res.json({
      success: true,
      found: true,
      data: {
        ...data,
        studentName: String(studentName || '').trim(),
        studentEmail: String(studentEmail || '').trim().toLowerCase(),
      },
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({
        success: false,
        code: err.code || 'CLASS_CREDIT_ERROR',
        message: err.message,
      });
    }
    return next(err);
  }
});

router.put('/class-credit-allocation', ...publicGuards, async (req, res, next) => {
  try {
    await classCreditAllocationService.assertNavEnabled(
      await classCreditAllocationService.isNavEnabled(),
    );
    const { studentId, studentName, studentEmail } = req.body || {};
    const semester = String((req.body && req.body.semester) || getCurrentSemester() || '').trim();
    const allocations = (req.body && req.body.allocations) || [];

    if (!semester) {
      return res.status(400).json({
        success: false,
        code: 'SEMESTER_REQUIRED',
        message: '請指定學期',
      });
    }

    const preview = classCreditAllocationService.isClassCreditPreviewStudent(studentId);
    const data = preview
      ? classCreditAllocationService.previewClassCreditDashboard(studentId, semester, allocations)
      : await classCreditAllocationService.saveStudentAllocations(studentId, semester, allocations);

    if (!preview) auditLogService.logAuditAsync({
      module: 'class_credit',
      action: 'student_allocation_saved',
      entityType: 'ClassCreditAllocation',
      entityId: req.studentAccount?.id != null ? req.studentAccount.id : 'unresolved',
      targetSummary: `semester=${semester}`,
      afterData: {
        semester,
        studentId,
        allocations: (Array.isArray(allocations) ? allocations : []).slice(0, 20).map((item) => ({
          classId: Number(item?.classId),
          hours: Number(item?.hours ?? item?.allocatedHours ?? 0),
        })),
      },
      req,
    });

    if (!preview) publicLookupAudit(req, {
      action: 'class_credit_allocation_save',
      entityType: 'ClassCreditAllocation',
      entityId: 'public_lookup',
      found: true,
      payload: { studentId, studentName, studentEmail, semester },
    });

    return res.json({
      success: true,
      found: true,
      data: {
        ...data,
        studentName: String(studentName || '').trim(),
        studentEmail: String(studentEmail || '').trim().toLowerCase(),
      },
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({
        success: false,
        code: err.code || 'CLASS_CREDIT_ERROR',
        message: err.message,
      });
    }
    return next(err);
  }
});

module.exports = router;
