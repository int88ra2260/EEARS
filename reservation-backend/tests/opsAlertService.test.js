'use strict';

const { createOpsAlerts } = require('../services/opsAlertService');

const HOUR = 60 * 60 * 1000;

function setup() {
  let t = Date.parse('2026-12-12T00:00:00Z');
  const sent = [];
  const alerts = createOpsAlerts({
    send: async (message) => { sent.push(message); },
    now: () => t,
  });
  return { alerts, sent, advance: (ms) => { t += ms; } };
}

describe('opsAlertService incidents', () => {
  it('alerts once, reminds after the repeat window, and reports recovery', async () => {
    const { alerts, sent, advance } = setup();

    await alerts.raise('job:x', '活動自動檢查', '2 場沒完成');
    await alerts.raise('job:x', '活動自動檢查', '2 場沒完成');
    expect(sent.map((m) => m.subject)).toEqual(['[EEARS 告警] 活動自動檢查異常']);

    advance(6 * HOUR);
    await alerts.raise('job:x', '活動自動檢查', '仍有 1 場');
    expect(sent[1].subject).toBe('[EEARS 告警] 活動自動檢查仍異常');
    expect(sent[1].text).toContain('異常開始');

    await alerts.resolve('job:x', '全部完成');
    await alerts.resolve('job:x', '全部完成');
    expect(sent.map((m) => m.subject)).toEqual([
      '[EEARS 告警] 活動自動檢查異常',
      '[EEARS 告警] 活動自動檢查仍異常',
      '[EEARS 恢復] 活動自動檢查已恢復正常',
    ]);
  });

  it('does not send a recovery notice when nothing was wrong', async () => {
    const { alerts, sent } = setup();
    await alerts.resolve('job:x', '全部完成');
    expect(sent).toEqual([]);
  });

  it('never lets a failed notification break the caller', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    const alerts = createOpsAlerts({ send: async () => { throw new Error('LINE down'); } });
    await expect(alerts.raise('job:x', '活動自動檢查', 'x')).resolves.toBeNull();
    jest.restoreAllMocks();
  });
});

describe('opsAlertService mail failures', () => {
  it('alerts immediately when Gmail throttles the login', async () => {
    const { alerts, sent } = setup();
    await alerts.recordMailFailure({ responseCode: 454 }, { throttled: true });
    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toBe('[EEARS 告警] 郵件寄送異常');
  });

  it('waits for five failures in a row, and a success resets the count', async () => {
    const { alerts, sent } = setup();
    for (let i = 0; i < 4; i += 1) await alerts.recordMailFailure({ code: 'ECONNECTION' });
    await alerts.recordMailSuccess();
    for (let i = 0; i < 4; i += 1) await alerts.recordMailFailure({ code: 'ECONNECTION' });
    expect(sent).toEqual([]);

    await alerts.recordMailFailure({ code: 'ECONNECTION' });
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toContain('連續 5 封信寄送失敗');

    await alerts.recordMailSuccess();
    expect(sent[1].subject).toBe('[EEARS 恢復] 郵件寄送已恢復正常');
  });

  it('reports only the error code, never the error message', async () => {
    const { alerts, sent } = setup();
    const err = { code: 'EENVELOPE', message: 'Recipient rejected: student@example.com' };
    for (let i = 0; i < 5; i += 1) await alerts.recordMailFailure(err);
    expect(sent[0].text).toContain('EENVELOPE');
    expect(JSON.stringify(sent)).not.toContain('student@example.com');
  });
});

describe('opsAlertService student feedback', () => {
  afterEach(() => {
    delete process.env.OPS_ALERT_STUDENT_FEEDBACK;
  });

  it('sends the case number and type only', async () => {
    const { alerts, sent } = setup();
    await alerts.notifyStudentFeedback({
      caseId: 42,
      kindLabel: '問題回報',
      categoryLabel: '預約',
      adminUrl: 'https://example.edu/admin/student-feedback',
    });
    expect(sent[0].subject).toBe('[EEARS] 新的學生回報 #42');
    expect(sent[0].text).toContain('問題回報／預約');
  });

  it('can be turned off', async () => {
    process.env.OPS_ALERT_STUDENT_FEEDBACK = 'false';
    const { alerts, sent } = setup();
    await alerts.notifyStudentFeedback({ caseId: 42 });
    expect(sent).toEqual([]);
  });
});

describe('opsAlertService default sender', () => {
  it('does not send anything under Jest', async () => {
    const fetchSpy = jest.fn();
    global.fetch = fetchSpy;
    process.env.OPS_ALERT_LINE_CHANNEL_TOKEN = 'token';
    process.env.OPS_ALERT_LINE_TO = 'U1';
    try {
      const alerts = createOpsAlerts();
      await alerts.raise('job:x', '活動自動檢查', 'x');
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      delete global.fetch;
      delete process.env.OPS_ALERT_LINE_CHANNEL_TOKEN;
      delete process.env.OPS_ALERT_LINE_TO;
    }
  });
});
