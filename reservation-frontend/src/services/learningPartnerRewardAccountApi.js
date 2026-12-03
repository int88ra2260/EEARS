/**
 * 學習有伴名次獎：學生帳戶資料填寫 API
 */
import { fetchClient } from '../utils/fetchClient';
import { withStudentAuth } from '../utils/studentSession';

const BASE = '/api/learning-partner/reward-accounts';

async function parseJson(res) {
  return res.json().catch(() => ({}));
}

function studentRequest(path, options = {}) {
  return fetchClient(path, withStudentAuth({
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  }));
}

export async function fetchMyRewardAccounts() {
  const res = await studentRequest(`${BASE}/mine`);
  const data = await parseJson(res);
  if (!res.ok) {
    const err = new Error(data.error || '載入失敗');
    err.status = res.status;
    err.code = data.code;
    throw err;
  }
  return Array.isArray(data.data) ? data.data : [];
}

export async function fetchMyCurrentRewardAccount({ semester, id } = {}) {
  const qs = new URLSearchParams();
  if (semester) qs.set('semester', String(semester));
  if (id) qs.set('id', String(id));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await studentRequest(`${BASE}/mine/current${suffix}`);
  const data = await parseJson(res);
  if (!res.ok) {
    const err = new Error(data.error || '載入失敗');
    err.status = res.status;
    err.code = data.code;
    err.data = data;
    throw err;
  }
  return data.data;
}

export async function submitMyRewardAccount(id, payload) {
  const res = await studentRequest(`${BASE}/mine/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  const data = await parseJson(res);
  if (!res.ok) {
    const err = new Error(data.error || '提交失敗');
    err.status = res.status;
    err.code = data.code;
    err.data = data;
    throw err;
  }
  return data.data;
}
