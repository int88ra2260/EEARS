#!/usr/bin/env node
/**
 * EEARS 外部監控。由 Windows 工作排程器定時執行（scripts/ops/setup-watchdog.ps1），
 * 必須在後端程序之外跑，後端掛掉時才發得出通知。
 *
 * 檢查：
 *   api      GET /api/health 沒回應，或資料庫狀態不是 ok
 *   restarts 兩次檢查之間 PM2 重啟太多次（讀 pm2.log，不呼叫 pm2 指令）
 *   backup   最近一份資料庫備份過舊或不存在（utils/backupHealthCheck）
 *   disk     後端與備份所在磁碟的剩餘空間低於 OPS_WATCHDOG_DISK_MIN_FREE_GB
 *
 * 通知管道見 utils/opsNotify.js。
 *
 * 用法：
 *   node scripts/ops-watchdog.js            檢查並在狀態改變時通知
 *   node scripts/ops-watchdog.js --dry-run  只印結果，不通知、不寫狀態
 *   node scripts/ops-watchdog.js --test     對所有已設定的管道送一則測試通知
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { evaluateBackupHealth, getBackupHealthConfig } = require('../utils/backupHealthCheck');
const { notify } = require('../utils/opsNotify');

const APP_NAME = process.env.OPS_WATCHDOG_APP_NAME || 'eears-backend';
const HEALTH_URL = process.env.OPS_WATCHDOG_HEALTH_URL
  || `http://127.0.0.1:${process.env.PORT || 3000}/api/health`;
const HEALTH_TIMEOUT_MS = 10 * 1000;
const API_FAILURES_BEFORE_ALERT = 2;
const RESTART_ALERT_THRESHOLD = positiveInt(process.env.OPS_WATCHDOG_RESTART_THRESHOLD, 3);
const REPEAT_ALERT_HOURS = positiveInt(process.env.OPS_WATCHDOG_REPEAT_HOURS, 6);
const DISK_MIN_FREE_GB = positiveInt(process.env.OPS_WATCHDOG_DISK_MIN_FREE_GB, 10);
const STATE_DIR = process.env.OPS_WATCHDOG_STATE_DIR
  || path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'EEARS');
const STATE_FILE = path.join(STATE_DIR, 'ops-watchdog-state.json');
const RUN_LOG_FILE = path.join(STATE_DIR, 'ops-watchdog.log');
const RUN_LOG_MAX_BYTES = 512 * 1024;
const PM2_LOG_FILE = path.join(process.env.PM2_HOME || path.join(os.homedir(), '.pm2'), 'pm2.log');

function positiveInt(raw, fallback) {
  const n = parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function nowIso() {
  return new Date().toISOString();
}

function loadState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch (_) {
    return { checks: {}, pm2LogOffset: null };
  }
}

function saveState(state) {
  fs.mkdirSync(STATE_DIR, { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}

function appendRunLog(line) {
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    if (fs.existsSync(RUN_LOG_FILE) && fs.statSync(RUN_LOG_FILE).size > RUN_LOG_MAX_BYTES) {
      fs.renameSync(RUN_LOG_FILE, `${RUN_LOG_FILE}.old`);
    }
    fs.appendFileSync(RUN_LOG_FILE, `${nowIso()} ${line}\n`);
  } catch (_) {
    // 監控本身寫不了 log 時不能中斷檢查。
  }
}

async function checkApi() {
  try {
    const res = await fetch(HEALTH_URL, { signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) });
    if (!res.ok) return { ok: false, detail: `健康檢查回應 HTTP ${res.status}` };
    const body = await res.json().catch(() => null);
    if (!body || body.status !== 'ok') {
      const db = body?.services?.db?.status || 'unknown';
      return { ok: false, detail: `後端有回應，但資料庫狀態是 ${db}` };
    }
    return { ok: true, detail: '後端與資料庫正常' };
  } catch (err) {
    const reason = err.name === 'TimeoutError' ? `${HEALTH_TIMEOUT_MS / 1000} 秒內沒有回應` : (err.cause?.code || err.message);
    return { ok: false, detail: `後端無回應（${reason}）` };
  }
}

function countPm2Exits(state) {
  let size;
  try {
    size = fs.statSync(PM2_LOG_FILE).size;
  } catch (_) {
    return { ok: true, unknown: true, detail: `找不到 ${PM2_LOG_FILE}，略過重啟檢查` };
  }

  const previous = state.pm2LogOffset;
  // 第一次執行，或 log 被輪替而變小：從目前位置開始算，不追溯舊紀錄。
  if (previous == null || previous > size) {
    state.pm2LogOffset = size;
    return { ok: true, detail: '開始追蹤 PM2 重啟紀錄' };
  }

  let text = '';
  if (size > previous) {
    const fd = fs.openSync(PM2_LOG_FILE, 'r');
    try {
      const buf = Buffer.alloc(size - previous);
      fs.readSync(fd, buf, 0, buf.length, previous);
      text = buf.toString('utf8');
    } finally {
      fs.closeSync(fd);
    }
  }
  state.pm2LogOffset = size;

  const escaped = APP_NAME.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const exits = (text.match(new RegExp(`App \\[${escaped}:\\d+\\] exited with code`, 'g')) || []).length;
  if (exits >= RESTART_ALERT_THRESHOLD) {
    return { ok: false, detail: `上次檢查後 ${APP_NAME} 結束並重啟了 ${exits} 次，可能在重複崩潰` };
  }
  return { ok: true, detail: `上次檢查後重啟 ${exits} 次` };
}

function checkBackup() {
  const result = evaluateBackupHealth();
  if (result.ok) {
    return { ok: true, detail: `最近備份 ${result.latestFile.name}（${result.latestFile.ageHours} 小時前）` };
  }
  const age = result.latestFile ? `，最近一份是 ${result.latestFile.ageHours} 小時前` : '';
  return { ok: false, detail: `資料庫備份異常（${result.code}${age}，上限 ${result.maxAgeHours} 小時）` };
}

function checkDisk(dirs = [path.join(__dirname, '..'), getBackupHealthConfig().dir]) {
  const roots = [...new Set(dirs.filter(Boolean).map((d) => path.parse(path.resolve(d)).root.toUpperCase()))];
  const low = [];
  const seen = [];
  for (const root of roots) {
    let stat;
    try {
      stat = fs.statfsSync(root);
    } catch (_) {
      continue;
    }
    const freeGb = Math.round((stat.bavail * stat.bsize) / 1e8) / 10;
    seen.push(`${root} 剩 ${freeGb} GB`);
    if (freeGb < DISK_MIN_FREE_GB) low.push(`${root} 只剩 ${freeGb} GB`);
  }
  if (!seen.length) return { ok: true, unknown: true, detail: '讀不到磁碟空間，略過檢查' };
  if (low.length) return { ok: false, detail: `磁碟空間不足（${low.join('、')}，下限 ${DISK_MIN_FREE_GB} GB）` };
  return { ok: true, detail: seen.join('、') };
}

const CHECK_LABELS = {
  api: '後端服務',
  restarts: 'PM2 重啟',
  backup: '資料庫備份',
  disk: '磁碟空間',
};

function failuresBeforeAlert(name) {
  return name === 'api' ? API_FAILURES_BEFORE_ALERT : 1;
}

/** 依本次結果更新狀態，回傳要寄出的事件。 */
function evaluate(state, results, now = Date.now()) {
  const events = [];
  for (const [name, result] of Object.entries(results)) {
    if (result.unknown) continue;
    const prev = state.checks[name] || { failures: 0, alerted: false };
    const next = { ...prev, detail: result.detail, checkedAt: new Date(now).toISOString() };

    if (result.ok) {
      if (prev.alerted) events.push({ type: 'recovered', name, detail: result.detail, since: prev.since });
      next.failures = 0;
      next.alerted = false;
      next.since = null;
      next.lastAlertAt = null;
    } else {
      next.failures = (prev.failures || 0) + 1;
      next.since = prev.since || new Date(now).toISOString();
      const due = next.failures >= failuresBeforeAlert(name);
      const repeatDue = prev.alerted && prev.lastAlertAt
        && now - Date.parse(prev.lastAlertAt) >= REPEAT_ALERT_HOURS * 60 * 60 * 1000;
      if ((due && !prev.alerted) || repeatDue) {
        events.push({ type: prev.alerted ? 'still_failing' : 'failing', name, detail: result.detail, since: next.since });
        next.alerted = true;
        next.lastAlertAt = new Date(now).toISOString();
      }
    }
    state.checks[name] = next;
  }
  return events;
}

function formatTaipei(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false });
}

function buildMail(events) {
  const failing = events.filter((e) => e.type !== 'recovered');
  const subject = failing.length
    ? `[EEARS 告警] ${failing.map((e) => CHECK_LABELS[e.name]).join('、')}異常`
    : `[EEARS 恢復] ${events.map((e) => CHECK_LABELS[e.name]).join('、')}已恢復正常`;

  const lines = [`主機：${os.hostname()}`, `時間：${formatTaipei(nowIso())}`, ''];
  for (const e of events) {
    const tag = { failing: '異常', still_failing: '仍異常', recovered: '已恢復' }[e.type];
    lines.push(`【${tag}】${CHECK_LABELS[e.name]}`);
    lines.push(`  ${e.detail}`);
    if (e.since) lines.push(`  異常開始：${formatTaipei(e.since)}`);
    lines.push('');
  }
  if (failing.length) {
    lines.push('建議先在伺服器上查看：');
    lines.push(`  pm2 status`);
    lines.push(`  pm2 logs ${APP_NAME} --lines 80 --nostream`);
    lines.push('');
    lines.push(`問題未排除時，每 ${REPEAT_ALERT_HOURS} 小時會再提醒一次。`);
  }
  return { subject, text: lines.join('\n') };
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has('--dry-run');

  if (args.has('--test')) {
    const report = await notify({
      subject: '[EEARS] 監控測試通知',
      text: `主機：${os.hostname()}\n時間：${formatTaipei(nowIso())}\n\n收到這則通知代表監控告警的設定正常。`,
    });
    console.log(`測試通知：${report}`);
    return report.includes('failed') ? 1 : 0;
  }

  const state = loadState();
  const results = {
    api: await checkApi(),
    restarts: countPm2Exits(state),
    backup: checkBackup(),
    disk: checkDisk(),
  };
  const summary = Object.entries(results)
    .map(([name, r]) => `${name}=${r.unknown ? 'skip' : r.ok ? 'ok' : 'FAIL'}`)
    .join(' ');

  const events = evaluate(state, results);
  for (const [name, r] of Object.entries(results)) {
    console.log(`${r.unknown ? '[略過]' : r.ok ? '[正常]' : '[異常]'} ${CHECK_LABELS[name]}：${r.detail}`);
  }

  if (dryRun) {
    if (events.length) console.log(`\n（試跑）會寄出：\n${buildMail(events).subject}`);
    return 0;
  }

  let exitCode = 0;
  if (events.length) {
    try {
      appendRunLog(`${summary} ${await notify(buildMail(events))}`);
    } catch (err) {
      // 全部管道都失敗時不更新告警狀態，下次執行會再試。
      appendRunLog(`${summary} notify=failed ${err.message}`);
      console.error(`告警通知送出失敗：${err.message}`);
      return 1;
    }
  } else {
    appendRunLog(summary);
  }
  if (Object.values(results).some((r) => !r.ok)) exitCode = 2;
  saveState(state);
  return exitCode;
}

if (require.main === module) {
  main()
    .then((code) => process.exit(code))
    .catch((err) => {
      appendRunLog(`crash ${err.message}`);
      console.error(err);
      process.exit(1);
    });
}

module.exports = { evaluate, buildMail, countPm2Exits, checkBackup, checkDisk, notify };
