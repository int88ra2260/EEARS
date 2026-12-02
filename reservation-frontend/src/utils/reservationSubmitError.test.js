import { handleAPIError } from './errorHandler';
import { isAlreadyReservedPayload } from './reservationSubmitError';

describe('isAlreadyReservedPayload', () => {
  it('recognizes the duplicate-reservation code', () => {
    expect(isAlreadyReservedPayload({
      code: 'ALREADY_RESERVED',
      error: '您已預約此活動',
    })).toBe(true);
  });

  it('recognizes the previous message without a code', () => {
    expect(isAlreadyReservedPayload({ error: '您已報名此活動' })).toBe(true);
  });

  it('does not treat other booking errors as already reserved', () => {
    expect(isAlreadyReservedPayload({ error: '活動名額已滿' })).toBe(false);
    expect(isAlreadyReservedPayload(null)).toBe(false);
  });
});

describe('handleAPIError already reserved', () => {
  it('shows the already-reserved notice instead of a generic validation error', () => {
    const message = handleAPIError(null, {
      status: 400,
      data: { code: 'ALREADY_RESERVED', error: '您已預約此活動' },
    });
    expect(message.zh).toBe('您已預約此活動');
    expect(message.display).toContain('您已預約此活動');
    expect(message.display).not.toContain('請求資料錯誤');
  });
});