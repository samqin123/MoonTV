import {
  emptyFilters,
  recommendationResult,
  recommendationUrl,
} from './douban-filters';

it('边缘服务启动时没有真实时间，收到请求后仍能筛选单年和年代', () => {
  jest.useFakeTimers();
  try {
    jest.setSystemTime(0);
    jest.isolateModules(() => {
      const filters =
        jest.requireActual<typeof import('./douban-filters')>(
          './douban-filters'
        );
      jest.setSystemTime(new Date('2026-06-01T00:00:00Z'));
      const query = (year: string) =>
        new URL(
          filters.recommendationUrl(
            'tv',
            { ...emptyFilters, year, sort: 'U' },
            0,
            25
          )
        ).searchParams;
      for (let year = 2019; year <= 2026; year++) {
        const params = query(String(year));
        expect(params.get('tags')).toBe('电视剧,' + year);
        expect(params.get('sort')).toBe('U');
      }
      expect(query('2010年代').get('tags')).toBe('电视剧,2010年代');
      expect(() => query('2018')).toThrow('无效的筛选条件');
      expect(() => query('2027')).toThrow('无效的筛选条件');
      jest.setSystemTime(new Date('2026-12-31T16:00:00Z'));
      expect(query('2027').get('tags')).toBe('电视剧,2027');
    });
  } finally {
    jest.useRealTimers();
  }
});

it('组合筛选条件使用豆瓣标签、排序和分页参数', () => {
  const url = new URL(
    recommendationUrl(
      'tv',
      {
        genre: '喜剧',
        region: '韩国',
        year: '2023',
        platform: 'Netflix',
        sort: 'R',
      },
      25,
      25
    )
  );
  expect(url.pathname).toBe('/rexxar/api/v2/tv/recommend');
  expect(url.searchParams.get('tags')).toBe('喜剧,韩国,2023,Netflix');
  expect(url.searchParams.get('selected_categories')).toBe(
    JSON.stringify({ 类型: '喜剧', 形式: '电视剧', 地区: '韩国' })
  );
  expect(url.searchParams.get('sort')).toBe('R');
  expect(url.searchParams.get('start')).toBe('25');
  expect(url.searchParams.get('count')).toBe('25');
});

it('全部电影综合排序使用电影标签翻页，指定筛选和其他排序保留原标签', () => {
  const query = (filters: Partial<typeof emptyFilters> = {}, start = 0) =>
    new URL(
      recommendationUrl('movie', { ...emptyFilters, ...filters }, start, 25)
    ).searchParams;
  const first = query();
  expect(first.get('tags')).toBe('电影');
  expect(first.has('sort')).toBe(false);
  const next = query({}, 25);
  expect(next.get('tags')).toBe('电影');
  expect(next.get('start')).toBe('25');
  expect(query({ year: '2024' }).get('tags')).toBe('2024');
  expect(query({ region: '日本' }).get('tags')).toBe('日本');
  expect(query({ genre: '剧情' }).get('tags')).toBe('剧情');
  expect(query({ sort: 'U' }).get('tags')).toBe('');
});

it('区分电影和综艺，不接受未知类型、平台或越界分页', () => {
  const show = new URL(recommendationUrl('show', emptyFilters, 0, 25));
  expect(show.searchParams.get('tags')).toBe('综艺');
  expect(show.searchParams.has('sort')).toBe(false);
  expect(recommendationUrl('movie', emptyFilters, 0, 25)).toContain(
    '/movie/recommend?'
  );
  expect(() =>
    recommendationUrl('movie', { ...emptyFilters, platform: 'Netflix' }, 0, 25)
  ).toThrow();
  expect(() =>
    recommendationUrl('show', { ...emptyFilters, genre: '科幻' }, 0, 25)
  ).toThrow();
  expect(() => recommendationUrl('tv', emptyFilters, -1, 25)).toThrow();
});

it('丢弃非影片条目后仍能继续分页，末页停止请求', () => {
  const items = [
    {
      id: '1',
      title: '影片',
      type: 'movie',
      year: '2024',
      rating: { value: 8.1 },
      pic: { large: 'pic' },
    },
    { id: 'ad', title: '广告', type: 'ad' },
  ];
  const first = recommendationResult({ items, total: 4 }, 0, 2);
  expect(first.list).toEqual([
    { id: '1', title: '影片', year: '2024', poster: 'pic', rate: '8.1' },
  ]);
  expect(first.hasMore).toBe(true);
  expect(recommendationResult({ items, total: 4 }, 2, 2).hasMore).toBe(false);
});
