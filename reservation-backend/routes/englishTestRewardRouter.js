'use strict';

const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { authMiddleware, requirePermission, P } = require('../middlewares/auth');
const { studentAuthMiddleware, bindStudentIdentity } = require('../middlewares/studentAuth');
const rewardService = require('../services/englishTestReward/rewardService');
const { ensureUploadDirSafely, isUploadStorageError, sendUploadStorageError } = require('../utils/uploadStorage');

const ALLOWED_MIME = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

function sendKnownError(res, err) {
  if (!err || !err.statusCode) return false;
  const body = {
    success: false,
    code: err.code || 'REWARD_ERROR',
    message: err.message,
  };
  if (err.extra) Object.assign(body, err.extra);
  res.status(err.statusCode).json(body);
  return true;
}

async function run(res, next, fn) {
  try {
    await fn();
  } catch (err) {
    if (sendKnownError(res, err)) return undefined;
    return next(err);
  }
  return undefined;
}

function createUpload() {
  ensureUploadDirSafely(rewardService.ensureUploadDir, 'english-test-reward');
  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => {
      try {
        rewardService.ensureUploadDir();
      } catch (err) {
        cb(err);
        return;
      }
      cb(null, rewardService.UPLOAD_DIR);
    },
    filename: (_req, file, cb) => {
      const stored = rewardService.storedFileName(file.originalname);
      if (!stored) {
        cb(new Error('請上傳 PDF、JPG、PNG 或 WEBP 成績單。'));
        return;
      }
      cb(null, stored);
    },
  });
  return multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      if (!ALLOWED_MIME.has(file.mimetype) || !rewardService.ALLOWED_EXT.has(ext)) {
        cb(new Error('請上傳 PDF、JPG、PNG 或 WEBP 成績單。'));
        return;
      }
      cb(null, true);
    },
  });
}

const upload = createUpload();

function acceptUpload(field) {
  return (req, res, next) => {
    upload.single(field)(req, res, (err) => {
      if (!err) return next();
      if (req.file) rewardService.unlinkStored(req.file.filename);
      if (isUploadStorageError(err)) return sendUploadStorageError(res, 'english-test-reward', err);
      const tooLarge = err.code === 'LIMIT_FILE_SIZE';
      return res.status(400).json({
        success: false,
        code: tooLarge ? 'FILE_TOO_LARGE' : 'FILE_TYPE_NOT_ALLOWED',
        message: tooLarge ? '成績單請上傳 5MB 以內的檔案。' : (err.message || '不支援的檔案格式。'),
      });
    });
  };
}

function requireStudentPortal(req, res, next) {
  if (rewardService.isStudentPortalVisible()) return next();
  return res.status(404).json({
    success: false,
    code: 'PORTAL_UNAVAILABLE',
    message: '這個功能尚未開放。',
  });
}

const excelUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (ext !== '.xlsx') {
      cb(new Error('請上傳 .xlsx 檔。'));
      return;
    }
    cb(null, true);
  },
});

function acceptExcel(req, res, next) {
  excelUpload.single('file')(req, res, (err) => {
    if (!err) return next();
    const tooLarge = err.code === 'LIMIT_FILE_SIZE';
    return res.status(400).json({
      success: false,
      code: tooLarge ? 'FILE_TOO_LARGE' : 'FILE_TYPE_NOT_ALLOWED',
      message: tooLarge ? 'Excel 請上傳 5MB 以內的檔案。' : (err.message || '請上傳 .xlsx 檔。'),
    });
  });
}

function sendFile(res, opened) {
  const name = path.basename(opened.downloadName || 'score-report').replace(/[\r\n"]/g, '');
  const ext = path.extname(name).toLowerCase();
  const fallback = `score-report${rewardService.ALLOWED_EXT.has(ext) ? ext : ''}`;
  res.setHeader('Content-Type', opened.mime);
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(name)}`
  );
  fs.createReadStream(opened.full).pipe(res);
}

const studentRouter = express.Router();
const adminRouter = express.Router();

studentRouter.get('/portal', (req, res) => {
  res.json({
    success: true,
    data: { visible: rewardService.isStudentPortalVisible() },
  });
});

studentRouter.use(studentAuthMiddleware, bindStudentIdentity());
studentRouter.use(requireStudentPortal);

studentRouter.get('/', (req, res, next) => run(res, next, async () => {
  const data = await rewardService.listRecords({
    admin: false,
    studentId: req.studentAccount.studentId,
    query: req.query,
  });
  res.json({ success: true, data });
}));

studentRouter.get('/:id/score-report', (req, res, next) => run(res, next, async () => {
  const opened = await rewardService.openScoreFile(req.params.id, {
    admin: false,
    studentId: req.studentAccount.studentId,
  });
  sendFile(res, opened);
}));

studentRouter.get('/:id', (req, res, next) => run(res, next, async () => {
  const data = await rewardService.getRecord(req.params.id, {
    admin: false,
    studentId: req.studentAccount.studentId,
  });
  res.json({ success: true, data });
}));

studentRouter.post('/preview', (req, res, next) => run(res, next, async () => {
  const data = await rewardService.previewForStudent(req.studentAccount, req.body || {});
  res.json({ success: true, data });
}));

studentRouter.post('/', acceptUpload('scoreReport'), (req, res, next) => run(res, next, async () => {
  try {
    const data = await rewardService.createStudentApplication(req.studentAccount, req.body || {}, req.file);
    res.status(201).json({ success: true, data });
  } catch (err) {
    if (req.file) rewardService.unlinkStored(req.file.filename);
    throw err;
  }
}));

adminRouter.use(authMiddleware, requirePermission(P.CAN_MANAGE_ENGLISH_TEST_REWARDS));

adminRouter.get('/import-template', (req, res) => {
  const buffer = rewardService.templateBuffer();
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="english-test-reward-import.xlsx"');
  res.send(buffer);
});

adminRouter.post('/import', acceptExcel, (req, res, next) => run(res, next, async () => {
  if (!req.file || !req.file.buffer) {
    res.status(400).json({ success: false, code: 'FILE_REQUIRED', message: '請上傳 Excel。' });
    return;
  }
  const data = await rewardService.importWorkbook(req.file.buffer, req);
  res.json({ success: true, data });
}));

adminRouter.get('/', (req, res, next) => run(res, next, async () => {
  const data = await rewardService.listRecords({ admin: true, query: req.query });
  res.json({ success: true, data });
}));

adminRouter.post('/', acceptUpload('scoreReport'), (req, res, next) => run(res, next, async () => {
  try {
    const data = await rewardService.createAdminRecord(req.body || {}, req.file, req.user, req);
    res.status(201).json({ success: true, data });
  } catch (err) {
    if (req.file) rewardService.unlinkStored(req.file.filename);
    throw err;
  }
}));

adminRouter.get('/:id/score-report', (req, res, next) => run(res, next, async () => {
  const opened = await rewardService.openScoreFile(req.params.id, { admin: true });
  sendFile(res, opened);
}));

adminRouter.get('/:id', (req, res, next) => run(res, next, async () => {
  const data = await rewardService.getRecord(req.params.id, { admin: true });
  res.json({ success: true, data });
}));

adminRouter.patch('/:id', (req, res, next) => run(res, next, async () => {
  const data = await rewardService.updateRecord(req.params.id, req.body || {}, req.user, req);
  res.json({ success: true, data });
}));

adminRouter.delete('/:id', (req, res, next) => run(res, next, async () => {
  await rewardService.removeRecord(req.params.id, req);
  res.json({ success: true, data: { id: Number(req.params.id) } });
}));

module.exports = {
  studentRouter,
  adminRouter,
};
