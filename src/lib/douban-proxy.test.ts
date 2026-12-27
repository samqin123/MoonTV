import {
  getDoubanCategories,
  getDoubanList,
  getFilteredCatalog,
} from './douban.client';
import { emptyFilters } from './douban-filters';
import {
  cdnUrl,
  defaults,
  imagePrefix,
  legacySettings,
  validSettings,
} from './douban-proxy';
import {
  imageRoute,
  invalidateSiteRoutes,
  readLocalRoutes,
  saveLocalRoutes,
} from './douban-proxy.client';

const cover = 'https://img3.doubanio.com/view/photo/a.jpg?w=2';
const hot = { kind: 'tv', category: 'show', type: 'show' } as const;
const original = global.fetch;
const mock = jest.fn();
const ok = (data: unknown) => ({ ok: true, json: async () => data });
beforeEach(() => {
  mock.mockReset();
  global.fetch = mock;
  localStorage.clear();
});
afterEach(() => {
  global.fetch = original;
  localStorage.clear();
  Reflect.deleteProperty(window, 'RUNTIME_CONFIG');
});

it('兼容已有开关、自定义前缀及本站图片代理', () => {
  expect(readLocalRoutes()).toEqual(defaults);
  localStorage.setItem('doubanProxyUrl', 'https://example.com/?url=');
  localStorage.setItem('imageProxyUrl', imagePrefix);
  expect(readLocalRoutes()).toMatchObject({ image: 'server', data: 'custom' });
  localStorage.setItem('enableImageProxy', 'false');
  localStorage.setItem('enableDoubanProxy', 'false');
  expect(readLocalRoutes()).toMatchObject({ image: 'direct', data: 'server' });
  expect(imageRoute(cover, legacySettings('', imagePrefix))).toBe(
    imagePrefix + encodeURIComponent(cover)
  );
  expect(
    validSettings({ ...defaults, image: 'custom', imageUrl: 'javascript:bad' })
  ).toBe(false);
});

it.each(['ali', 'tencent'] as const)(
  '只改写豆瓣域名，保留路径和参数 %s',
  (mode) => {
    const suffix = mode === 'ali' ? 'com' : 'net';
    expect(imageRoute(cover, { ...defaults, image: mode })).toBe(
      'https://img.doubanio.cmliussss.' + suffix + '/view/photo/a.jpg?w=2'
    );
    for (const host of [
      'img3.doubanio.com.example.org',
      'image.tmdb.org',
      'lain.bgm.tv',
    ]) {
      const src = 'https://' + host + '/test.jpg';
      expect(imageRoute(src, { ...defaults, image: mode })).toBe(src);
    }
    expect(
      cdnUrl('https://movie.douban.com/j/search_subjects?a=1', mode, 'data')
    ).toBe(
      'https://movie.douban.cmliussss.' + suffix + '/j/search_subjects?a=1'
    );
  }
);

it('站点线路共享一次配置读取，个人覆盖和恢复跟随均生效', async () => {
  Object.assign(window, { RUNTIME_CONFIG: { STORAGE_TYPE: 'd1' } });
  mock
    .mockResolvedValueOnce(ok({ ...defaults, data: 'ali', image: 'tencent' }))
    .mockResolvedValue(ok({ items: [] }));
  saveLocalRoutes(defaults);
  await invalidateSiteRoutes();
  await getDoubanCategories(hot);
  saveLocalRoutes({ ...defaults, data: 'tencent' });
  await getDoubanCategories(hot);
  saveLocalRoutes(defaults);
  await getDoubanCategories(hot);
  expect(
    mock.mock.calls.map(([url]) => new URL(url, 'https://local.test').hostname)
  ).toEqual([
    'local.test',
    'm.douban.cmliussss.com',
    'm.douban.cmliussss.net',
    'm.douban.cmliussss.com',
  ]);
});

it('CDN 失败后保留本站 TMDB 结果及筛选和分页参数', async () => {
  saveLocalRoutes({ ...defaults, data: 'ali' });
  const fallback = { list: [{ id: 'tmdb:1' }] };
  mock
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(ok(fallback))
    .mockResolvedValueOnce(ok({ bad: true }))
    .mockResolvedValueOnce(ok({ list: [] }));
  await expect(getDoubanCategories(hot)).resolves.toEqual(fallback);
  expect(mock.mock.calls[1][0]).toContain('/api/douban/categories?kind=tv');
  await getFilteredCatalog(
    'show',
    { ...emptyFilters, region: '韩国', sort: 'U' },
    25,
    25
  );
  const params = new URL(mock.mock.calls[3][0], 'https://local.test')
    .searchParams;
  expect(params.get('region')).toBe('韩国');
  expect(params.get('start')).toBe('25');
  expect(params.get('sort')).toBe('U');
});

it('自定义分类解析 subjects，Top250 继续由本站处理', async () => {
  saveLocalRoutes({
    ...defaults,
    data: 'custom',
    dataUrl: 'https://example.org/?url=',
  });
  mock
    .mockResolvedValueOnce(
      ok({ subjects: [{ id: '7', title: '电影', cover, rate: '8.0' }] })
    )
    .mockResolvedValueOnce(ok({ list: [] }));
  const result = await getDoubanList({ tag: '热门', type: 'movie' });
  expect(result.list[0]).toMatchObject({ id: '7', poster: cover, rate: '8.0' });
  expect(mock.mock.calls[0][0]).toContain(
    'https://example.org/?url=https%3A%2F%2Fmovie.douban.com'
  );
  await getDoubanList({ tag: 'top250', type: 'movie' });
  expect(mock.mock.calls[1][0]).toContain('/api/douban?tag=top250');
});
