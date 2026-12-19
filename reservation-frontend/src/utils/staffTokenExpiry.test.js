import { armStaffTokenExpiry, planStaffTokenExpiry, staffTokenExpiryMs } from './staffTokenExpiry';

describe('staffTokenExpiry', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test('reads exp as milliseconds', () => {
    expect(staffTokenExpiryMs({ exp: 100 })).toBe(100000);
    expect(staffTokenExpiryMs(null)).toBeNull();
    expect(staffTokenExpiryMs({ exp: '100' })).toBeNull();
  });

  test('treats a past exp as already expired', () => {
    const now = 1_000_000;
    expect(planStaffTokenExpiry(now - 1, now)).toEqual({
      expired: true,
      warnNow: false,
      warnInMs: null,
      expireInMs: 0,
    });
  });

  test('warns inside the last 15 minutes and schedules logout at one hour', () => {
    const now = 1_000_000;
    const insideWarning = planStaffTokenExpiry(now + 10 * 60 * 1000, now);
    expect(insideWarning.expired).toBe(false);
    expect(insideWarning.warnNow).toBe(true);
    expect(insideWarning.expireInMs).toBe(10 * 60 * 1000);

    const freshHour = planStaffTokenExpiry(now + 60 * 60 * 1000, now);
    expect(freshHour.warnNow).toBe(false);
    expect(freshHour.warnInMs).toBe(45 * 60 * 1000);
    expect(freshHour.expireInMs).toBe(60 * 60 * 1000);
  });

  test('logs out when the timer fires without a navigation', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-29T03:00:00.000Z'));
    const onExpire = vi.fn();
    const onWarn = vi.fn();
    const now = Date.now();
    const disarm = armStaffTokenExpiry({
      expMs: now + 60 * 60 * 1000,
      now,
      onExpire,
      onWarn,
    });

    vi.advanceTimersByTime(45 * 60 * 1000);
    expect(onWarn).toHaveBeenCalledTimes(1);
    expect(onExpire).not.toHaveBeenCalled();

    vi.advanceTimersByTime(15 * 60 * 1000);
    expect(onExpire).toHaveBeenCalledTimes(1);
    disarm();
  });
});
