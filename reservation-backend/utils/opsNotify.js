/**
 * 維運通知管道（外部監控、後端內部告警、部署流程共用）。
 * 至少設定一個；兩個都設定時各送一份，任一成功即算送出。
 *   LINE   OPS_ALERT_LINE_CHANNEL_TOKEN + OPS_ALERT_LINE_TO（LINE 官方帳號 Messaging API）
 *   Email  OPS_ALERT_EMAIL_TO，以 GMAIL_USER 寄出
 * 訊息會送到外部服務，內容不可含學生個資。
 */
const nodemailer = require('nodemailer');

const LINE_MULTICAST_URL = 'https://api.line.me/v2/bot/message/multicast';
const LINE_TEXT_MAX = 5000;
const SEND_TIMEOUT_MS = 10 * 1000;

function listEnv(name) {
  return String(process.env[name] || '').split(',').map((s) => s.trim()).filter(Boolean);
}

function configuredChannels() {
  const channels = [];
  if (process.env.OPS_ALERT_LINE_CHANNEL_TOKEN && listEnv('OPS_ALERT_LINE_TO').length) channels.push('line');
  if (listEnv('OPS_ALERT_EMAIL_TO').length) channels.push('email');
  return channels;
}

async function sendLine({ subject, text }) {
  const body = `${subject}\n\n${text}`.slice(0, LINE_TEXT_MAX);
  const res = await fetch(LINE_MULTICAST_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.OPS_ALERT_LINE_CHANNEL_TOKEN.trim()}`,
    },
    body: JSON.stringify({ to: listEnv('OPS_ALERT_LINE_TO'), messages: [{ type: 'text', text: body }] }),
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  });
  if (!res.ok) {
    const detail = await res.json().then((j) => j.message).catch(() => '');
    throw new Error(`LINE 回應 HTTP ${res.status}${detail ? ` ${detail}` : ''}`);
  }
}

async function sendEmail({ subject, text }) {
  const user = process.env.GMAIL_USER;
  const pass = String(process.env.GMAIL_PASS || '').replace(/\s+/g, '');
  if (!user || !pass) throw new Error('GMAIL_USER / GMAIL_PASS 未設定');

  const transport = nodemailer.createTransport({ service: 'gmail', auth: { user, pass } });
  try {
    await transport.sendMail({ from: user, to: listEnv('OPS_ALERT_EMAIL_TO').join(','), subject, text });
  } finally {
    transport.close();
  }
}

const SENDERS = { line: sendLine, email: sendEmail };

/** 對所有已設定的管道送出；任一成功即回傳，全部失敗才丟錯。 */
async function notify(message) {
  const channels = configuredChannels();
  if (!channels.length) {
    throw new Error('沒有設定通知管道（OPS_ALERT_LINE_CHANNEL_TOKEN + OPS_ALERT_LINE_TO，或 OPS_ALERT_EMAIL_TO）');
  }
  const results = await Promise.allSettled(channels.map((c) => SENDERS[c](message)));
  const report = channels.map((c, i) => (
    results[i].status === 'fulfilled' ? `${c}=sent` : `${c}=failed(${results[i].reason.message})`
  )).join(' ');
  if (results.every((r) => r.status === 'rejected')) throw new Error(report);
  return report;
}

module.exports = { notify, configuredChannels };
