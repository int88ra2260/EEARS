/** 後台登入剩餘不到這個時間時，顯示即將過期提醒。 */
export const STAFF_TOKEN_WARNING_LEAD_MS = 15 * 60 * 1000;

/**
 * @param {object|null|undefined} payload
 * @returns {number|null} JWT exp，毫秒
 */
export function staffTokenExpiryMs(payload) {
  if (!payload || typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) return null;
  return payload.exp * 1000;
}

/**
 * @param {number} expMs
 * @param {number} [now]
 * @returns {{ expired: boolean, warnNow: boolean, warnInMs: number|null, expireInMs: number }}
 */
export function planStaffTokenExpiry(expMs, now = Date.now()) {
  const timeLeft = expMs - now;
  if (timeLeft <= 0) {
    return { expired: true, warnNow: false, warnInMs: null, expireInMs: 0 };
  }
  const warnNow = timeLeft <= STAFF_TOKEN_WARNING_LEAD_MS;
  return {
    expired: false,
    warnNow,
    warnInMs: warnNow ? null : timeLeft - STAFF_TOKEN_WARNING_LEAD_MS,
    expireInMs: timeLeft,
  };
}

/**
 * 排定到期登出與提前提醒。呼叫端在頁面停留期間保持這組計時器。
 * @param {{ expMs: number, now?: number, onExpire: () => void, onWarn: () => void, schedule?: (fn: () => void, ms: number) => number }} options
 * @returns {() => void}
 */
export function armStaffTokenExpiry({
  expMs,
  now = Date.now(),
  onExpire,
  onWarn,
  schedule = (fn, ms) => setTimeout(fn, ms),
}) {
  const plan = planStaffTokenExpiry(expMs, now);
  if (plan.expired) {
    onExpire();
    return () => {};
  }

  const timers = [];
  if (plan.warnNow) onWarn();
  else if (plan.warnInMs != null) timers.push(schedule(onWarn, plan.warnInMs));
  timers.push(schedule(onExpire, plan.expireInMs));

  return () => {
    timers.forEach((id) => clearTimeout(id));
  };
}
