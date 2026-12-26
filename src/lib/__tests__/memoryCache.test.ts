import { clearMemoryCache, withCache } from '../memoryCache';

describe('memoryCache', () => {
  beforeEach(() => {
    clearMemoryCache();
    jest.useRealTimers();
  });

  it('命中缓存时不再执行 loader', async () => {
    const loader = jest.fn().mockResolvedValue({ value: 1 });
    const first = await withCache('k1', 60, loader);
    const second = await withCache('k1', 60, loader);
    expect(first).toEqual({ value: 1 });
    expect(second).toEqual({ value: 1 });
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('TTL 过期后重新执行 loader', async () => {
    jest.useFakeTimers();
    const loader = jest
      .fn()
      .mockResolvedValueOnce('a')
      .mockResolvedValueOnce('b');
    expect(await withCache('k2', 10, loader)).toBe('a');
    jest.advanceTimersByTime(11 * 1000);
    expect(await withCache('k2', 10, loader)).toBe('b');
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('不同 key 互不影响，clearMemoryCache 清空缓存', async () => {
    const loader = jest.fn().mockResolvedValue('x');
    await withCache('k3', 60, loader);
    await withCache('k4', 60, loader);
    expect(loader).toHaveBeenCalledTimes(2);
    clearMemoryCache();
    await withCache('k3', 60, loader);
    expect(loader).toHaveBeenCalledTimes(3);
  });

  it('loader 抛错时不写入缓存', async () => {
    const loader = jest.fn().mockRejectedValue(new Error('boom'));
    await expect(withCache('k5', 60, loader)).rejects.toThrow('boom');
    loader.mockResolvedValue('ok');
    expect(await withCache('k5', 60, loader)).toBe('ok');
  });
});
