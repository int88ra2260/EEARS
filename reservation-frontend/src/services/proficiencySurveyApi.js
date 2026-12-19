const ADMIN = '/api/admin/proficiency-surveys';
const STUDENT = '/api/student/proficiency-survey';

async function request(token, url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.body && !(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, { ...options, headers });
  if (options.raw) return res;
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) {
    const error = new Error(json.message || '請求失敗');
    error.status = res.status;
    error.code = json.code;
    throw error;
  }
  return json.data;
}

export function listProficiencySurveys(token) {
  return request(token, ADMIN);
}

export function createProficiencySurvey(token, body) {
  return request(token, ADMIN, { method: 'POST', body: JSON.stringify(body) });
}

export function getProficiencySurvey(token, id) {
  return request(token, `${ADMIN}/${id}`);
}

export function generateProficiencyRoster(token, id) {
  return request(token, `${ADMIN}/${id}/roster`, { method: 'POST' });
}

export function publishProficiencySurvey(token, id) {
  return request(token, `${ADMIN}/${id}/publish`, { method: 'POST' });
}

export function closeProficiencySurvey(token, id) {
  return request(token, `${ADMIN}/${id}/close`, { method: 'POST' });
}

export function listProficiencyMembers(token, id, params = {}) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value) qs.set(key, value);
  });
  const query = qs.toString();
  return request(token, `${ADMIN}/${id}/members${query ? `?${query}` : ''}`);
}

export function getProficiencyMember(token, surveyId, memberId) {
  return request(token, `${ADMIN}/${surveyId}/members/${memberId}`);
}

export function approveProficiencyMember(token, surveyId, memberId, body) {
  return request(token, `${ADMIN}/${surveyId}/members/${memberId}/approve`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function ingestProficiencyMember(token, surveyId, memberId, body) {
  return request(token, `${ADMIN}/${surveyId}/members/${memberId}/ingest`, {
    method: 'POST',
    body: JSON.stringify(body || {}),
  });
}

export function returnProficiencyMember(token, surveyId, memberId, body) {
  return request(token, `${ADMIN}/${surveyId}/members/${memberId}/return`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function addProficiencyMember(token, surveyId, studentId) {
  return request(token, `${ADMIN}/${surveyId}/members`, {
    method: 'POST',
    body: JSON.stringify({ studentId }),
  });
}

export function notifyProficiencyDepartments(token, surveyId, body) {
  return request(token, `${ADMIN}/${surveyId}/notify`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function listProficiencyDepartments(token) {
  return request(token, `${ADMIN}/departments`);
}

export function updateProficiencyDepartment(token, code, body) {
  return request(token, `${ADMIN}/departments/${encodeURIComponent(code)}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
}

export async function openProficiencyFile(token, surveyId, fileId, filename) {
  const res = await request(token, `${ADMIN}/${surveyId}/files/${fileId}`, { raw: true });
  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    throw new Error(json.message || '無法開啟檔案');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.download = filename || 'score';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function getStudentProficiencySurvey(token) {
  return request(token, `${STUDENT}/current`);
}

export function saveStudentProficiencySurvey(token, body) {
  return request(token, `${STUDENT}/current`, { method: 'PUT', body: JSON.stringify(body) });
}

export function uploadStudentProficiencyFile(token, file, expectedRevision) {
  const body = new FormData();
  body.append('file', file);
  body.append('expectedRevision', String(expectedRevision ?? ''));
  return request(token, `${STUDENT}/current/files`, { method: 'POST', body });
}

export function deleteStudentProficiencyFile(token, fileId, expectedRevision) {
  const query = new URLSearchParams({ expectedRevision: String(expectedRevision ?? '') });
  return request(token, `${STUDENT}/current/files/${fileId}?${query}`, { method: 'DELETE' });
}
