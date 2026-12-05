'use strict';

const multer = require('multer');

const MAX_PASSBOOK_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_PASSBOOK_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

/**
 * 存摺照片：僅 memory 暫存，由 service 驗證檔頭後寫入私有目錄。
 * 不使用使用者提供的檔名作為儲存檔名。
 */
const passbookImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PASSBOOK_IMAGE_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_PASSBOOK_MIME.has(file.mimetype)) return cb(null, true);
    return cb(new Error('只允許上傳 JPG / PNG / WebP 圖片'));
  },
});

module.exports = {
  passbookImageUpload,
  MAX_PASSBOOK_IMAGE_BYTES,
  ALLOWED_PASSBOOK_MIME,
};
