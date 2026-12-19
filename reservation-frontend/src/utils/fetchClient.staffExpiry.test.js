import { handleAuthSessionInvalidResponse } from './fetchClient';

function expiredResponse(body) {
  return new Response(JSON.stringify(body), {
    status: 401,
    headers: { 'content-type': 'application/json' },
  });
}

describe('staff token expiry response', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  test('keeps the staff session when a student token expires', async () => {
    localStorage.setItem('token', 'staff-token');
    localStorage.setItem('userRole', 'admin');
    await handleAuthSessionInvalidResponse(
      expiredResponse({ code: 'TOKEN_EXPIRED', error: '登入已過期，請重新登入' }),
      { authorization: 'Bearer student-token' },
    );
    expect(localStorage.getItem('token')).toBe('staff-token');
    expect(localStorage.getItem('userRole')).toBe('admin');
  });

  test('clears the staff session and asks the app to sign out', async () => {
    localStorage.setItem('token', 'staff-token');
    localStorage.setItem('userRole', 'admin');
    localStorage.setItem('username', 'admin');
    const events = [];
    const onExpired = (event) => events.push(event.type);
    window.addEventListener('eears:staff-token-expired', onExpired);

    await handleAuthSessionInvalidResponse(
      expiredResponse({ code: 'TOKEN_EXPIRED', error: '認證令牌已過期，請重新登入' }),
      { authorization: 'Bearer staff-token' },
    );

    expect(localStorage.getItem('token')).toBeNull();
    expect(localStorage.getItem('userRole')).toBeNull();
    expect(localStorage.getItem('username')).toBeNull();
    expect(events).toEqual(['eears:staff-token-expired']);
    window.removeEventListener('eears:staff-token-expired', onExpired);
  });
});
