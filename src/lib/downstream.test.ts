import { getDetailFromApi, searchFromApi } from './downstream';

jest.mock('./config', () => ({
  API_CONFIG: {
    search: { path: '/q=', pagePath: '/q={query}&page={page}', headers: {} },
    detail: { path: '/id=', headers: {} },
  },
}));

const site = { key: 'local', name: '测试', api: 'https://test.invalid' };
const original = global.fetch;
const first = 'https://test.invalid/first.m3u8?sig=demo%2Btest&time=1';
const second = 'https://test.invalid/sub/second.m3u8?a=1$2&b=a+b';
const item = {
  vod_id: 1,
  vod_name: '测试',
  vod_play_url: '1$' + first + '#2$' + second,
};
afterEach(() => {
  global.fetch = original;
});

it('搜索首尾页保留完整参数，不混入相邻集数和其他线路', async () => {
  const other = 'https://test.invalid/tiny.m3u8';
  const page1 = {
    ...item,
    vod_play_url: '短$' + other + '$$$' + item.vod_play_url,
  };
  global.fetch = jest
    .fn()
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ list: [page1], pagecount: 2 }),
    })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ list: [item] }) });
  const results = await searchFromApi(site, '测试', undefined, {
    signal: new AbortController().signal,
    maxPages: 2,
  });
  expect(results.map((r) => r.episodes)).toEqual([
    [first, second],
    [first, second],
  ]);
});

it('详情和 HTML 后备路径均保留 URL 参数及其原始编码', async () => {
  const html = '<p>1$' + first.replace('&', '&amp;') + '</p>';
  global.fetch = jest
    .fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ({ list: [item] }) })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ list: [{ vod_content: html }] }),
    })
    .mockResolvedValueOnce({ ok: true, text: async () => html });
  expect((await getDetailFromApi(site, '1')).episodes).toEqual([first, second]);
  expect((await getDetailFromApi(site, '1')).episodes).toEqual([first]);
  expect(
    (await getDetailFromApi({ ...site, detail: site.api }, '1')).episodes
  ).toEqual([first]);
});
