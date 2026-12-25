import { getTmdbCategoryFallback } from '@/lib/tmdb-categories';

describe('TMDB category fallback', () => {
  const originalFetch = global.fetch;
  const originalToken = process.env.TMDB_READ_ACCESS_TOKEN;

  beforeEach(() => {
    process.env.TMDB_READ_ACCESS_TOKEN = 'test-token';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalToken === undefined) delete process.env.TMDB_READ_ACCESS_TOKEN;
    else process.env.TMDB_READ_ACCESS_TOKEN = originalToken;
  });

  it('maps variety results to poster cards', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        results: [{ id: 12, name: '综艺', poster_path: '/poster.jpg', vote_average: 8 }],
      }),
    });
    const result = await getTmdbCategoryFallback('tv', 'show', 'show', 0, 20);
    expect(result?.list[0]).toMatchObject({
      id: 'tmdb:tv:12',
      title: '综艺',
      poster: 'https://image.tmdb.org/t/p/w500/poster.jpg',
      rate: '8.0',
    });
  });

  it('does not substitute unrelated categories', async () => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock;
    await expect(getTmdbCategoryFallback('tv', 'show', '国内', 0, 20)).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
