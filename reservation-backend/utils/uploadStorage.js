const logger = require('./logger');

const UPLOAD_STORAGE_UNAVAILABLE = 'UPLOAD_STORAGE_UNAVAILABLE';
const STORAGE_ERROR_CODES = new Set(['EPERM', 'EACCES', 'ENOENT', 'ENOSPC', 'EROFS']);

function isUploadStorageError(err) {
  return Boolean(err && STORAGE_ERROR_CODES.has(err.code));
}

// 錯誤訊息含伺服器路徑，只寫 log，不回給前端。
function sendUploadStorageError(res, label, err) {
  logger.error(`[${label}] 上傳檔案無法寫入（${err.code}）`, err);
  return res.status(503).json({
    success: false,
    code: UPLOAD_STORAGE_UNAVAILABLE,
    message: '檔案暫時無法儲存，請稍後再試或聯絡英語中心。',
  });
}

// 在路由載入時呼叫。目錄建不起來只能讓上傳失敗，不能讓整個後端啟動失敗。
function ensureUploadDirSafely(ensure, label) {
  try {
    ensure();
    return true;
  } catch (err) {
    logger.warn(`[${label}] 無法建立上傳目錄（${err.code || err.message}），上傳時會再試一次`);
    return false;
  }
}

module.exports = {
  UPLOAD_STORAGE_UNAVAILABLE,
  isUploadStorageError,
  sendUploadStorageError,
  ensureUploadDirSafely,
};
