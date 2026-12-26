import { createRateLimiter } from '../rateLimit';

describe('rateLimit', () => {
  it('超过次数后触发限流，reset 后恢复', () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 60_000 });
    expect(limiter.isLimited('ip1')).toBe(false);
    limiter.record('ip1');
    limiter.record('ip1');
    expect(limiter.isLimited('ip1')).toBe(true);
    expect(limiter.isLimited('ip2')).toBe(false);
    limiter.reset('ip1');
    expect(limiter.isLimited('ip1')).toBe(false);
  });

  it('时间窗口结束后恢复', () => {
    jest.useFakeTimers();
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000 });
    limiter.record('ip1');
    expect(limiter.isLimited('ip1')).toBe(true);
    jest.advanceTimersByTime(1001);
    expect(limiter.isLimited('ip1')).toBe(false);
    jest.useRealTimers();
  });
});
