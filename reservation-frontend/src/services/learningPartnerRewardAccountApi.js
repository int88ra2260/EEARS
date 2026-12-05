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
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  return fetchClient(path, withStudentAuth({
    ...options,
    headers: {
      ...(options.body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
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

async function throwPassbookError(res, fallback) {
  const data = await parseJson(res);
  const err = new Error(data.error || fallback);
  err.status = res.status;
  err.code = data.code;
  throw err;
}

export async function uploadMyPassbookImage(id, file) {
  const formData = new FormData();
  formData.append('passbook', file);
  const res = await studentRequest(`${BASE}/mine/${encodeURIComponent(id)}/passbook`, {
    method: 'POST',
    body: formData,
  });
  if (!res.ok) await throwPassbookError(res, '存摺照片上傳失敗');
  const data = await parseJson(res);
  return data.data;
}

export async function deleteMyPassbookImage(id) {
  const res = await studentRequest(`${BASE}/mine/${encodeURIComponent(id)}/passbook`, {
    method: 'DELETE',
  });
  if (!res.ok) await throwPassbookError(res, '存摺照片刪除失敗');
  const data = await parseJson(res);
  return data.data;
}

/** 回傳 Blob；呼叫端負責 URL.createObjectURL / revokeObjectURL。 */
export async function fetchMyPassbookImageBlob(id) {
  const res = await studentRequest(`${BASE}/mine/${encodeURIComponent(id)}/passbook`);
  if (!res.ok) await throwPassbookError(res, '存摺照片載入失敗');
  return res.blob();
}
