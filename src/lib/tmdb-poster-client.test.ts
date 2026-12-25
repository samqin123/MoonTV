import { getFallbackPoster } from '@/lib/tmdb-poster-client';

describe('TMDB poster request cache', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('shares an in-flight request for the same title and year', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        poster: 'https://image.tmdb.org/t/p/w500/test.jpg',
      }),
    });
    global.fetch = fetchMock;
    const first = getFallbackPoster('测试电影', 'movie', '2024');
    const second = getFallbackPoster('测试电影', 'movie', '2024');
    expect(first).toBe(second);
    await expect(first).resolves.toContain('test.jpg');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns null when the request fails', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('offline'));
    await expect(getFallbackPoster('失败测试', 'tv')).resolves.toBeNull();
  });
});
