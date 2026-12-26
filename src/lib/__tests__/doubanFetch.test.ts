/**
 * @jest-environment node
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { fetchDoubanJson } from '../doubanFetch';

describe('fetchDoubanJson', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('成功时返回解析后的 JSON，并携带豆瓣请求头', async () => {
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ items: [1, 2] }),
    });
    (global as any).fetch = mockFetch;

    const data = await fetchDoubanJson<{ items: number[] }>(
      'https://m.douban.com/api'
    );
    expect(data).toEqual({ items: [1, 2] });
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('https://m.douban.com/api');
    expect(init.headers.Referer).toBe('https://movie.douban.com/');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('非 2xx 响应抛出带状态码的错误', async () => {
    (global as any).fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 418,
      json: async () => ({}),
    });
    await expect(fetchDoubanJson('https://m.douban.com/api')).rejects.toThrow(
      'HTTP error! Status: 418'
    );
  });

  it('超时中止请求', async () => {
    (global as any).fetch = jest.fn().mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
          );
        })
    );
    await expect(
      fetchDoubanJson('https://m.douban.com/api', { timeoutMs: 10 })
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});
