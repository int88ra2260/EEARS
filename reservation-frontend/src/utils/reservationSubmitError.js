/**
 * 判斷預約 API 是否表示「這場已經預約過」。
 * 後端以 code / errorCode 為準；舊回應只帶「您已報名此活動」時也視為同一情況。
 */

const LEGACY_ALREADY_RESERVED_TEXT = '您已報名此活動';
const ALREADY_RESERVED_TEXT = '您已預約此活動';

export function isAlreadyReservedPayload(data) {
  if (!data || typeof data !== 'object') return false;
  const code = data.code || data.errorCode;
  if (code === 'ALREADY_RESERVED') return true;
  const text = String(data.error || data.message || '').trim();
  return text === LEGACY_ALREADY_RESERVED_TEXT || text === ALREADY_RESERVED_TEXT;
}
