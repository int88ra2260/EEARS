/**
 * 學習有伴後台 API 薄層
 */
import { fetchClient } from '../utils/fetchClient';
import { downloadBlob } from './englishTestApi';

const BASE = '/api/admin/learning-partner';

function authHeaders(token) {
  return { Authorization: `Bearer ${token}` };
}

async function parseJson(res) {
  return res.json().catch(() => ({}));
}

async function throwIfNotOk(res, fallback = '請求失敗') {
  const data = await parseJson(res);
  if (!res.ok) {
    const err = new Error(data.error || data.message || fallback);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export async function fetchLearningPartnerTeams(token, queryParams) {
  const qs = queryParams instanceof URLSearchParams ? queryParams.toString() : new URLSearchParams(queryParams).toString();
  const res = await fetchClient(`${BASE}/teams?${qs}`, { headers: authHeaders(token) });
  return throwIfNotOk(res, '載入團體列表失敗');
}

export async function fetchLearningPartnerFunnel(token, semester) {
  const qs = new URLSearchParams({ semester: String(semester || '') });
  const res = await fetchClient(`${BASE}/funnel?${qs}`, { headers: authHeaders(token) });
  return throwIfNotOk(res, '載入營運成效失敗');
}

export async function fetchLearningPartnerOutcome(token, semester) {
  const qs = new URLSearchParams({ semester: String(semester || '') });
  const res = await fetchClient(`${BASE}/outcome?${qs}`, { headers: authHeaders(token) });
  return throwIfNotOk(res, '載入成績對照失敗');
}

export async function fetchLearningPartnerTeamById(token, teamId) {
  const res = await fetchClient(`${BASE}/teams/${teamId}`, { headers: authHeaders(token) });
  return throwIfNotOk(res, '載入團體詳情失敗');
}

export async function exportLearningPartnerTeamsCsv(token) {
  const res = await fetchClient(`${BASE}/export?format=csv`, { headers: authHeaders(token) });
  if (!res.ok) {
    const data = await parseJson(res);
    throw new Error(data.error || '匯出失敗');
  }
  return res.blob();
}

export function downloadLearningPartnerExport(blob, fileName) {
  downloadBlob(blob, fileName);
}

export async function notifyLearningPartnerRewardAccounts(token, { semester, deadlineDate }) {
  const res = await fetchClient(`${BASE}/reward-accounts/notify`, {
    method: 'POST',
    headers: { ...authHeaders(token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ semester, deadlineDate }),
  });
  return throwIfNotOk(res, '寄送獲獎通知失敗');
}

export async function notifyLearningPartnerRewardAccountsDemo(token, { semester, deadlineDate }) {
  const res = await fetchClient(`${BASE}/reward-accounts/notify-demo`, {
    method: 'POST',
    headers: { ...authHeaders(token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ semester, deadlineDate }),
  });
  return throwIfNotOk(res, '寄送中心 DEMO 失敗');
}

export async function fetchLearningPartnerRewardAccounts(token, { semester, status = 'all' } = {}) {
  const qs = new URLSearchParams({
    semester: String(semester || ''),
    status: String(status || 'all'),
  });
  const res = await fetchClient(`${BASE}/reward-accounts?${qs}`, { headers: authHeaders(token) });
  return throwIfNotOk(res, '載入帳戶填寫狀態失敗');
}

export async function fetchLearningPartnerRewardAccountPassbookBlob(token, id) {
  const res = await fetchClient(`${BASE}/reward-accounts/${encodeURIComponent(id)}/passbook`, {
    headers: authHeaders(token),
  });
  if (!res.ok) {
    const data = await parseJson(res);
    throw new Error(data.error || '載入存摺照片失敗');
  }
  return res.blob();
}

export async function exportLearningPartnerRewardAccountsCsv(token, semester) {
  const qs = new URLSearchParams({ semester: String(semester || '') });
  const res = await fetchClient(`${BASE}/reward-accounts/export?${qs}`, { headers: authHeaders(token) });
  if (!res.ok) {
    const data = await parseJson(res);
    throw new Error(data.error || '匯出失敗');
  }
  return res.blob();
}
