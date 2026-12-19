'use strict';

const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const { authMiddleware } = require('../middlewares/auth');
const { P } = require('../auth/permissions');
const { hasPermission } = require('../auth/accessProfile');
const { studentAuthMiddleware, bindStudentIdentity } = require('../middlewares/studentAuth');
const survey = require('../services/proficiencySurvey/surveyService');
const { ensureUploadDirSafely, isUploadStorageError, sendUploadStorageError } = require('../utils/uploadStorage');

const router = express.Router();
const studentRouter = express.Router();

function access(req) {
  const manage = hasPermission(req.user, P.CAN_MANAGE_PROFICIENCY_SURVEY);
  const review = manage || hasPermission(req.user, P.CAN_REVIEW_PROFICIENCY_SURVEY);
  return { user: req.user, manage, review };
}

function gate(req, res, next) {
  const row = access(req);
  if (!row.review) {
    return res.status(403).json({ success: false, code: 'FORBIDDEN', message: '沒有英語能力調查權限' });
  }
  req.surveyAccess = row;
  return next();
}

async function run(res, next, fn) {
  try {
    await fn();
  } catch (error) {
    if (error instanceof survey.SurveyError || error?.status) {
      return res.status(error.status || 400).json({
        success: false,
        code: error.code || 'SURVEY_ERROR',
        message: error.message,
      });
    }
    return next(error);
  }
  return undefined;
}

function createUpload() {
  ensureUploadDirSafely(survey.ensureUploadDir, 'proficiency-survey');
  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => {
      try {
        survey.ensureUploadDir();
      } catch (error) {
        cb(error);
        return;
      }
      cb(null, survey.UPLOAD_DIR);
    },
    filename: (_req, file, cb) => {
      const stored = survey.storedFileName(file.originalname);
      if (!stored) {
        cb(new Error('請上傳 PDF、JPG 或 PNG'));
        return;
      }
      cb(null, stored);
    },
  });
  return multer({
    storage,
    limits: { fileSize: 10 * 1024 * 1024, files: survey.MAX_FILES },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      if (!survey.ALLOWED_MIME.has(file.mimetype) || !survey.ALLOWED_EXT.has(ext)) {
        cb(new Error('請上傳 PDF、JPG 或 PNG'));
        return;
      }
      cb(null, true);
    },
  });
}

const upload = createUpload();

router.use(authMiddleware, gate);

router.get('/', (req, res, next) => run(res, next, async () => {
  res.json({ success: true, data: await survey.listSurveys(req.surveyAccess) });
}));

router.post('/', (req, res, next) => run(res, next, async () => {
  res.status(201).json({ success: true, data: await survey.createSurvey(req.surveyAccess, req.body || {}) });
}));

router.get('/departments', (req, res, next) => run(res, next, async () => {
  res.json({ success: true, data: await survey.listDepartments(req.surveyAccess) });
}));

router.put('/departments/:code', (req, res, next) => run(res, next, async () => {
  res.json({
    success: true,
    data: await survey.updateDepartment(req.surveyAccess, req.params.code, req.body || {}),
  });
}));

router.get('/:id', (req, res, next) => run(res, next, async () => {
  res.json({ success: true, data: await survey.getSurvey(req.surveyAccess, req.params.id) });
}));

router.put('/:id', (req, res, next) => run(res, next, async () => {
  res.json({ success: true, data: await survey.updateDraft(req.surveyAccess, req.params.id, req.body || {}) });
}));

router.post('/:id/roster', (req, res, next) => run(res, next, async () => {
  res.json({ success: true, data: await survey.generateRoster(req.surveyAccess, req.params.id) });
}));

router.post('/:id/publish', (req, res, next) => run(res, next, async () => {
  res.json({ success: true, data: await survey.publishSurvey(req.surveyAccess, req.params.id) });
}));

router.post('/:id/close', (req, res, next) => run(res, next, async () => {
  res.json({ success: true, data: await survey.closeSurvey(req.surveyAccess, req.params.id) });
}));

router.get('/:id/members', (req, res, next) => run(res, next, async () => {
  res.json({ success: true, data: await survey.listMembers(req.surveyAccess, req.params.id, req.query || {}) });
}));

router.post('/:id/members', (req, res, next) => run(res, next, async () => {
  res.status(201).json({
    success: true,
    data: await survey.addMember(req.surveyAccess, req.params.id, req.body?.studentId),
  });
}));

router.delete('/:id/members/:studentId', (req, res, next) => run(res, next, async () => {
  res.json({
    success: true,
    data: await survey.removeMember(req.surveyAccess, req.params.id, req.params.studentId),
  });
}));

router.get('/:id/members/:memberId', (req, res, next) => run(res, next, async () => {
  res.json({
    success: true,
    data: await survey.memberDetail(req.surveyAccess, req.params.id, req.params.memberId),
  });
}));

router.post('/:id/members/:memberId/approve', (req, res, next) => run(res, next, async () => {
  res.json({
    success: true,
    data: await survey.approveMember(req.surveyAccess, req.params.id, req.params.memberId, req.body || {}),
  });
}));

router.post('/:id/members/:memberId/ingest', (req, res, next) => run(res, next, async () => {
  res.json({
    success: true,
    data: await survey.ingestMember(req.surveyAccess, req.params.id, req.params.memberId, req.body || {}),
  });
}));

router.post('/:id/members/:memberId/return', (req, res, next) => run(res, next, async () => {
  res.json({
    success: true,
    data: await survey.returnMember(req.surveyAccess, req.params.id, req.params.memberId, req.body || {}),
  });
}));

router.get('/:id/files/:fileId', (req, res, next) => run(res, next, async () => {
  const opened = await survey.openFile(req.surveyAccess, req.params.id, req.params.fileId);
  res.setHeader('Content-Type', opened.file.mime);
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(opened.file.originalName)}"`);
  fs.createReadStream(opened.full).pipe(res);
}));

router.post('/:id/notify', (req, res, next) => run(res, next, async () => {
  res.json({ success: true, data: await survey.notifyDepartments(req.surveyAccess, req.params.id, req.body || {}) });
}));

studentRouter.use(studentAuthMiddleware, bindStudentIdentity());

studentRouter.get('/current', (req, res, next) => run(res, next, async () => {
  res.json({ success: true, data: await survey.studentTask(req.studentAccount.studentId) });
}));

studentRouter.put('/current', (req, res, next) => run(res, next, async () => {
  const submitting = req.body?.submit === true;
  res.json({
    success: true,
    data: await survey.saveStudentSubmission(req.studentAccount.studentId, req.body || {}, { submitting }),
  });
}));

studentRouter.post('/current/files', (req, res, next) => {
  upload.single('file')(req, res, (error) => {
    if (isUploadStorageError(error)) {
      return sendUploadStorageError(res, 'proficiency-survey', error);
    }
    if (error) {
      return res.status(400).json({
        success: false,
        code: 'UPLOAD',
        message: error.message || '上傳失敗',
      });
    }
    return run(res, next, async () => {
      if (!req.file) {
        return res.status(400).json({ success: false, code: 'UPLOAD', message: '請選擇檔案' });
      }
      try {
        res.json({
          success: true,
          data: await survey.addStudentFile(
            req.studentAccount.studentId,
            req.file,
            req.body?.expectedRevision,
          ),
        });
      } catch (error) {
        if (req.file?.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
        throw error;
      }
      return undefined;
    });
  });
});

studentRouter.delete('/current/files/:fileId', (req, res, next) => run(res, next, async () => {
  res.json({
    success: true,
    data: await survey.deleteStudentFile(
      req.studentAccount.studentId,
      req.params.fileId,
      req.query?.expectedRevision,
    ),
  });
}));

studentRouter.get('/current/files/:fileId', (req, res, next) => run(res, next, async () => {
  const task = await survey.studentTask(req.studentAccount.studentId);
  if (!task.survey) {
    return res.status(404).json({ success: false, code: 'NOT_FOUND', message: '目前沒有調查' });
  }
  const opened = await survey.openFile(null, task.survey.id, req.params.fileId, req.studentAccount.studentId);
  res.setHeader('Content-Type', opened.file.mime);
  fs.createReadStream(opened.full).pipe(res);
  return undefined;
}));

module.exports = { router, studentRouter };
