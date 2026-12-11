/**
 * 後端程序內的維運告警：寄信失敗、排程出錯、新學生回報。
 * 後端整個掛掉時由外部監控（scripts/ops-watchdog.js）負責，這裡只處理程序還活著時才看得到的事。
 *
 * 同一個問題只通知一次，未恢復時每 OPS_WATCHDOG_REPEAT_HOURS 小時再提醒；恢復時通知一次。
 * 狀態只存在記憶體，後端重啟後重新計算。
 * 訊息會送到 LINE 等外部服務，只放數量、代碼與案件編號，不放學生個資或錯誤原文。
 */
const os = require('os');
const logger = require('../utils/logger');
const { notify, configuredChannels } = require('../utils/opsNotify');

const HOUR_MS = 60 * 60 * 1000;
const MAIL_FAILURES_BEFORE_ALERT = 5;

function positiveInt(raw, fallback) {
  const n = parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function defaultSend(message) {
  if (process.env.NODE_ENV === 'test' || !configuredChannels().length) return Promise.resolve(null);
  return notify(message);
}

function stamp(now) {
  const time = new Date(now).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false });
  return `主機：${os.hostname()}\n時間：${time}`;
}

function createOpsAlerts({ send = defaultSend, now = () => Date.now() } = {}) {
  const incidents = new Map();
  let mailFailures = 0;

  function deliver(message) {
    return Promise.resolve()
      .then(() => send(message))
      .catch((err) => {
        logger.warn(`[ops-alert] 通知送出失敗：${err.message}`);
        return null;
      });
  }

  function raise(key, label, detail) {
    const t = now();
    const repeatMs = positiveInt(process.env.OPS_WATCHDOG_REPEAT_HOURS, 6) * HOUR_MS;
    const prev = incidents.get(key);
    if (prev && t - prev.lastAlertAt < repeatMs) return Promise.resolve(null);
    incidents.set(key, { label, since: prev ? prev.since : t, lastAlertAt: t });
    const since = prev ? `\n異常開始：${new Date(prev.since).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false })}` : '';
    return deliver({
      subject: `[EEARS 告警] ${label}${prev ? '仍' : ''}異常`,
      text: `${stamp(t)}\n\n${detail}${since}\n\n詳細錯誤請看：pm2 logs eears-backend --lines 200 --nostream`,
    });
  }

  function resolve(key, detail) {
    const prev = incidents.get(key);
    if (!prev) return Promise.resolve(null);
    incidents.delete(key);
    return deliver({ subject: `[EEARS 恢復] ${prev.label}已恢復正常`, text: `${stamp(now())}\n\n${detail}` });
  }

  function recordMailFailure(err, { throttled = false } = {}) {
    if (throttled) {
      return raise('mail', '郵件寄送', 'Gmail 暫時拒絕登入，學生目前收不到驗證碼、預約與報名通知。系統會冷卻 15 分鐘後自動再試。');
    }
    mailFailures += 1;
    if (mailFailures < MAIL_FAILURES_BEFORE_ALERT) return Promise.resolve(null);
    const code = (err && (err.code || err.responseCode)) || 'unknown';
    return raise('mail', '郵件寄送', `連續 ${mailFailures} 封信寄送失敗（最近錯誤代碼 ${code}），學生可能收不到驗證碼與通知信。`);
  }

  function recordMailSuccess() {
    mailFailures = 0;
    return resolve('mail', '信件已能正常寄出。');
  }

  function notifyStudentFeedback({ caseId, kindLabel, categoryLabel, adminUrl }) {
    if (String(process.env.OPS_ALERT_STUDENT_FEEDBACK || 'true').trim().toLowerCase() === 'false') {
      return Promise.resolve(null);
    }
    const kind = [kindLabel, categoryLabel].filter(Boolean).join('／');
    return deliver({
      subject: `[EEARS] 新的學生回報 #${caseId}`,
      text: `${stamp(now())}\n\n${kind ? `類型：${kind}\n` : ''}請到後台查看：${adminUrl || '學生回報'}`,
    });
  }

  return { raise, resolve, recordMailFailure, recordMailSuccess, notifyStudentFeedback };
}

module.exports = { ...createOpsAlerts(), createOpsAlerts };
