'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const mockSendMail = jest.fn();
jest.mock('nodemailer', () => ({
  createTransport: () => ({ sendMail: mockSendMail, close: () => {} }),
}));

const HOUR = 60 * 60 * 1000;
const ok = { ok: true, detail: 'ok' };
const fail = { ok: false, detail: 'fail' };

function loadWatchdog(pm2Home) {
  let mod;
  jest.isolateModules(() => {
    process.env.PM2_HOME = pm2Home || os.tmpdir();
    mod = require('../scripts/ops-watchdog');
  });
  return mod;
}

describe('ops watchdog alert decisions', () => {
  const { evaluate, buildMail } = loadWatchdog();
  const t0 = Date.parse('2026-12-11T00:00:00Z');

  it('waits for two API failures so a deploy restart does not page anyone', () => {
    const state = { checks: {} };
    expect(evaluate(state, { api: fail }, t0)).toEqual([]);
    const events = evaluate(state, { api: fail }, t0 + 5 * 60 * 1000);
    expect(events).toEqual([expect.objectContaining({ type: 'failing', name: 'api' })]);
  });

  it('does not repeat the alert every run, but reminds after the repeat window', () => {
    const state = { checks: {} };
    evaluate(state, { backup: fail }, t0);
    expect(evaluate(state, { backup: fail }, t0 + HOUR)).toEqual([]);
    const reminder = evaluate(state, { backup: fail }, t0 + 6 * HOUR);
    expect(reminder).toEqual([expect.objectContaining({ type: 'still_failing', name: 'backup' })]);
  });

  it('sends a recovery notice only after an alert went out', () => {
    const state = { checks: {} };
    evaluate(state, { api: fail }, t0);
    expect(evaluate(state, { api: ok }, t0 + 1)).toEqual([]);

    evaluate(state, { api: fail }, t0 + 2);
    evaluate(state, { api: fail }, t0 + 3);
    const events = evaluate(state, { api: ok }, t0 + 4);
    expect(events).toEqual([expect.objectContaining({ type: 'recovered', name: 'api' })]);
  });

  it('ignores checks that could not run', () => {
    const state = { checks: {} };
    expect(evaluate(state, { restarts: { ok: true, unknown: true, detail: 'skip' } }, t0)).toEqual([]);
    expect(state.checks.restarts).toBeUndefined();
  });

  it('puts the failing checks in the subject', () => {
    const mail = buildMail([{ type: 'failing', name: 'api', detail: '後端無回應', since: new Date(t0).toISOString() }]);
    expect(mail.subject).toBe('[EEARS 告警] 後端服務異常');
    expect(mail.text).toContain('後端無回應');
    expect(mail.text).toContain('pm2 logs eears-backend');
  });
});

describe('ops watchdog notification channels', () => {
  const ENV_KEYS = ['OPS_ALERT_LINE_CHANNEL_TOKEN', 'OPS_ALERT_LINE_TO', 'OPS_ALERT_EMAIL_TO', 'GMAIL_USER', 'GMAIL_PASS'];
  const saved = {};
  const message = { subject: '[EEARS 告警] 後端服務異常', text: '後端無回應' };
  let notify;

  beforeEach(() => {
    // 先載入模組（會讀 .env），再清掉通知設定，避免用到伺服器上的真實設定。
    ({ notify } = loadWatchdog());
    ENV_KEYS.forEach((k) => { saved[k] = process.env[k]; delete process.env[k]; });
    global.fetch = jest.fn();
    mockSendMail.mockReset();
  });

  afterEach(() => {
    ENV_KEYS.forEach((k) => {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    });
    delete global.fetch;
  });

  function setLine() {
    process.env.OPS_ALERT_LINE_CHANNEL_TOKEN = 'line-token';
    process.env.OPS_ALERT_LINE_TO = 'U1, U2';
  }

  function setEmail() {
    process.env.OPS_ALERT_EMAIL_TO = 'ops@example.com';
    process.env.GMAIL_USER = 'sender@example.com';
    process.env.GMAIL_PASS = 'app pass';
  }

  it('pushes to every LINE recipient with the channel token', async () => {
    setLine();
    global.fetch.mockResolvedValue({ ok: true });
    await expect(notify(message)).resolves.toBe('line=sent');

    const [url, init] = global.fetch.mock.calls[0];
    expect(url).toBe('https://api.line.me/v2/bot/message/multicast');
    expect(init.headers.Authorization).toBe('Bearer line-token');
    const body = JSON.parse(init.body);
    expect(body.to).toEqual(['U1', 'U2']);
    expect(body.messages[0].text).toContain('後端服務異常');
  });

  it('counts as sent when LINE fails but email goes out', async () => {
    setLine();
    setEmail();
    global.fetch.mockResolvedValue({ ok: false, status: 429, json: async () => ({ message: 'monthly limit' }) });
    mockSendMail.mockResolvedValue({});

    const report = await notify(message);
    expect(report).toContain('line=failed(LINE 回應 HTTP 429 monthly limit)');
    expect(report).toContain('email=sent');
    expect(report).not.toContain('line-token');
  });

  it('fails when every channel fails, so the next run retries', async () => {
    setLine();
    setEmail();
    global.fetch.mockRejectedValue(new Error('network down'));
    mockSendMail.mockRejectedValue(new Error('smtp down'));
    await expect(notify(message)).rejects.toThrow(/line=failed.*email=failed/);
  });

  it('fails when no channel is configured', async () => {
    await expect(notify(message)).rejects.toThrow('沒有設定通知管道');
  });
});

describe('ops watchdog disk space', () => {
  afterEach(() => {
    delete process.env.OPS_WATCHDOG_DISK_MIN_FREE_GB;
  });

  it('passes when the disk has room', () => {
    process.env.OPS_WATCHDOG_DISK_MIN_FREE_GB = '1';
    const { checkDisk } = loadWatchdog();
    const result = checkDisk([os.tmpdir()]);
    expect(result.ok).toBe(true);
    expect(result.detail).toMatch(/剩 [\d.]+ GB/);
  });

  it('fails when free space is under the limit', () => {
    process.env.OPS_WATCHDOG_DISK_MIN_FREE_GB = '999999';
    const { checkDisk } = loadWatchdog();
    const result = checkDisk([os.tmpdir(), os.tmpdir()]);
    expect(result.ok).toBe(false);
    expect(result.detail).toContain('下限 999999 GB');
    expect(result.detail.match(/只剩/g)).toHaveLength(1);
  });
});

describe('ops watchdog PM2 restart counting', () => {
  let dir;
  let logFile;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eears-watchdog-'));
    logFile = path.join(dir, 'pm2.log');
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const exitLine = (app) => `2026-12-11T02:33:30: PM2 log: App [${app}:0] exited with code [1] via signal [SIGINT]\n`;

  it('starts from the end of the log on the first run, then counts new crashes', () => {
    fs.writeFileSync(logFile, exitLine('eears-backend').repeat(50));
    const { countPm2Exits } = loadWatchdog(dir);
    const state = {};

    expect(countPm2Exits(state).ok).toBe(true);

    fs.appendFileSync(logFile, exitLine('eears-backend').repeat(2) + exitLine('other-app').repeat(5));
    expect(countPm2Exits(state)).toEqual(expect.objectContaining({ ok: true }));

    fs.appendFileSync(logFile, exitLine('eears-backend').repeat(3));
    expect(countPm2Exits(state)).toEqual(expect.objectContaining({ ok: false }));
  });

  it('restarts counting when the log was rotated', () => {
    fs.writeFileSync(logFile, exitLine('eears-backend').repeat(50));
    const { countPm2Exits } = loadWatchdog(dir);
    const state = {};
    countPm2Exits(state);

    fs.writeFileSync(logFile, exitLine('eears-backend'));
    expect(countPm2Exits(state).ok).toBe(true);
    expect(state.pm2LogOffset).toBe(fs.statSync(logFile).size);
  });

  it('skips the check when PM2 has no log', () => {
    const { countPm2Exits } = loadWatchdog(dir);
    expect(countPm2Exits({})).toEqual(expect.objectContaining({ unknown: true }));
  });
});
