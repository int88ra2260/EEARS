import { fetchClient } from '../utils/fetchClient';
import { withStudentAuth } from '../utils/studentSession';

async function parseJson(res) {
  return res.json().catch(() => ({}));
}

function staffRequest(token, path, options = {}) {
  return fetchClient(path, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body && !(options.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  });
}

export async function fetchRewardPortal() {
  const res = await fetchClient('/api/student/english-test-rewards/portal');
  const data = await parseJson(res);
  return { ok: res.ok, data };
}

export async function fetchMyRewards() {
  const res = await fetchClient('/api/student/english-test-rewards', withStudentAuth());
  const data = await parseJson(res);
  return { ok: res.ok, data };
}

export async function previewMyReward(payload) {
  const res = await fetchClient('/api/student/english-test-rewards/preview', withStudentAuth({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }));
  const data = await parseJson(res);
  return { ok: res.ok, data };
}

export async function submitMyReward(formData) {
  const res = await fetchClient('/api/student/english-test-rewards', withStudentAuth({
    method: 'POST',
    body: formData,
  }));
  const data = await parseJson(res);
  return { ok: res.ok, data };
}

export async function fetchAdminRewards(token, query) {
  const params = new URLSearchParams();
  Object.entries(query || {}).forEach(([key, value]) => {
    if (value) params.set(key, value);
  });
  const qs = params.toString();
  const res = await staffRequest(token, `/api/admin/english-test-rewards${qs ? `?${qs}` : ''}`);
  const data = await parseJson(res);
  return { ok: res.ok, data };
}

export async function createAdminReward(token, formData) {
  const res = await staffRequest(token, '/api/admin/english-test-rewards', {
    method: 'POST',
    body: formData,
  });
  const data = await parseJson(res);
  return { ok: res.ok, data };
}

export async function updateAdminReward(token, id, payload) {
  const res = await staffRequest(token, `/api/admin/english-test-rewards/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  const data = await parseJson(res);
  return { ok: res.ok, data };
}

export async function deleteAdminReward(token, id) {
  const res = await staffRequest(token, `/api/admin/english-test-rewards/${id}`, { method: 'DELETE' });
  const data = await parseJson(res);
  return { ok: res.ok, data };
}

export async function importAdminRewards(token, file) {
  const body = new FormData();
  body.append('file', file);
  const res = await staffRequest(token, '/api/admin/english-test-rewards/import', {
    method: 'POST',
    body,
  });
  const data = await parseJson(res);
  return { ok: res.ok, data };
}

async function downloadBlob(res, filename) {
  if (!res.ok) {
    const data = await parseJson(res);
    return { ok: false, data };
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return { ok: true, data: {} };
}

export async function downloadRewardTemplate(token) {
  const res = await staffRequest(token, '/api/admin/english-test-rewards/import-template');
  return downloadBlob(res, 'english-test-reward-import.xlsx');
}

export async function downloadRewardScore(token, id, filename) {
  const res = await staffRequest(token, `/api/admin/english-test-rewards/${id}/score-report`);
  return downloadBlob(res, filename || 'score-report');
}
