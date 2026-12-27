import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useSearchParams } from 'next/navigation';
import { ReadableStream as NodeStream } from 'stream/web';
import { TextDecoder as Decoder, TextEncoder as Encoder } from 'util';

import { getDoubanCategories, getFilteredCatalog } from '@/lib/douban.client';

import DoubanPage from './douban/page';
import SearchPage from './search/page';

jest.mock('next/navigation', () => ({
  useSearchParams: jest.fn(),
  useRouter: () => ({}),
}));
jest.mock(
  '@/components/PageLayout',
  () =>
    ({ children }: { children: React.ReactNode }) =>
      <div>{children}</div>
);
jest.mock(
  '@/components/VideoCard',
  () =>
    ({
      title,
      items,
      preferBest,
    }: {
      title?: string;
      items?: { title: string; source: string }[];
      preferBest: boolean;
    }) =>
      (
        <span>
          {items
            ? items[0].title + '-' + (preferBest ? 'auto' : items[0].source)
            : title}
        </span>
      )
);
jest.mock('@/lib/douban.client', () => ({
  getDoubanCategories: jest.fn(),
  getFilteredCatalog: jest.fn(),
}));
jest.mock('@/lib/db.client', () => ({
  getSearchHistory: async () => [],
  subscribeToDataUpdates: () => () => undefined,
  addSearchHistory: jest.fn(),
}));

const params = useSearchParams as jest.Mock;
const select = async (label: string, name: string) => {
  fireEvent.pointerDown(screen.getByLabelText(label), { button: 0 });
  fireEvent.click(await screen.findByRole('option', { name }));
};
Object.assign(globalThis, {
  PointerEvent: MouseEvent,
  ResizeObserver: class {
    observe = jest.fn();
    unobserve = jest.fn();
    disconnect = jest.fn();
  },
});
HTMLElement.prototype.scrollIntoView = jest.fn();
HTMLElement.prototype.getAnimations = () => [];
const originalFetch = global.fetch;
Object.assign(globalThis, { ReadableStream: NodeStream, TextDecoder: Decoder });
afterEach(() => {
  global.fetch = originalFetch;
  localStorage.removeItem('fluidSearch');
  jest.clearAllMocks();
});

it('筛选后聚合卡片按选择的源播放，切换模式保留条件，重置后恢复列表', async () => {
  localStorage.setItem('fluidSearch', 'false');
  params.mockReturnValue(new URLSearchParams({ q: '春' }));
  const item = {
    id: '1',
    title: '春天',
    source: 'a',
    source_name: '甲',
    year: '2024',
    episodes: ['url'],
  };
  const results = [
    item,
    { ...item, source: 'b', source_name: '乙' },
    { ...item, id: '2', title: '春雨', year: '2023' },
  ];
  global.fetch = jest
    .fn()
    .mockResolvedValue({ ok: true, json: async () => ({ results }) });
  render(<SearchPage />);
  await screen.findByText('春天-auto');
  await select('视频源', '乙');
  expect(screen.getByText('春天-b')).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox', { name: '聚合' }));
  expect(screen.getAllByText('春天', { selector: 'span' })).toHaveLength(1);
  await select('年份', '2023');
  expect(screen.getByText(/没有符合筛选条件/)).toBeTruthy();
  fireEvent.click(screen.getByText('重置筛选'));
  expect(screen.getAllByText('春天', { selector: 'span' })).toHaveLength(2);
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(global.fetch).toHaveBeenCalledWith(
    '/api/search?q=' + encodeURIComponent('春'),
    expect.anything()
  );
});

it('精准搜索同步过滤片名和卡片，切换时不重新请求，清除失效选择', async () => {
  params.mockReturnValue(new URLSearchParams({ q: '血战' }));
  const results = ['血战钢锯岭', '血色浪漫', '战狼'].map((title, i) => ({
    title,
    id: String(i),
    source: 'a',
    source_name: '甲',
    year: '2024',
    episodes: ['url'],
  }));
  global.fetch = jest
    .fn()
    .mockResolvedValue({ ok: true, json: async () => ({ results }) });
  render(<SearchPage />);
  await screen.findByText('血战钢锯岭-auto');
  const toggle = screen.getByRole('checkbox', { name: '精准搜索' });
  expect(screen.queryByText('战狼-auto')).toBeNull();
  fireEvent.pointerDown(screen.getByLabelText('片名'), { button: 0 });
  await screen.findByRole('option', { name: '血战钢锯岭' });
  expect(screen.queryByRole('option', { name: '血色浪漫' })).toBeNull();
  fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
  fireEvent.click(toggle);
  expect(screen.getByText('战狼-auto')).toBeTruthy();
  await select('片名', '战狼');
  fireEvent.click(toggle);
  expect(screen.getByText('血战钢锯岭-auto')).toBeTruthy();
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

it('流式结果未完成时可以查看和筛选，后续批次保留筛选条件', async () => {
  params.mockReturnValue(new URLSearchParams({ q: '春' }));
  const encoder = new Encoder();
  let send: (value: object) => void = () => undefined;
  const item = {
    id: '1',
    title: '春天',
    source: 'a',
    source_name: '甲',
    year: '2024',
    episodes: ['url'],
  };
  const body = new ReadableStream({
    start(controller) {
      send = (data) =>
        controller.enqueue(
          encoder.encode('data: ' + JSON.stringify(data) + '\n\n')
        );
      send({ type: 'start', total: 2 });
      send({ type: 'source', index: 1, results: [item] });
    },
  });
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    headers: { get: () => 'text/event-stream' },
    body,
  });
  render(<SearchPage />);
  await screen.findByText('春天-auto');
  expect(global.fetch).toHaveBeenCalledWith(
    '/api/search?q=' + encodeURIComponent('春') + '&stream=auto',
    expect.anything()
  );
  expect(screen.getByText(/1\/2 个视频源/)).toBeTruthy();
  await select('视频源', '甲');
  send({
    type: 'source',
    index: 0,
    results: [
      { ...item, source: 'b', source_name: '乙', title: '春雨' },
      { ...item, id: '9', title: '夏天' },
    ],
  });
  send({ type: 'complete' });
  await screen.findByText(/2\/2 个视频源/);
  expect(screen.getByText('春天-a')).toBeTruthy();
  expect(screen.queryByText('春雨-auto')).toBeNull();
  fireEvent.click(screen.getByText('重置筛选'));
  expect(screen.getByText('春雨-auto')).toBeTruthy();
  expect(screen.queryByText('夏天-auto')).toBeNull();
});

it('热门入口保持原有分类请求，筛选支持翻页并忽略旧结果', async () => {
  params.mockReturnValue(new URLSearchParams({ type: 'tv' }));
  const data = (title: string, hasMore = false) => ({
    code: 200,
    list: [{ id: title, title }],
    hasMore,
  });
  (getDoubanCategories as jest.Mock).mockResolvedValue(data('热门剧集'));
  let resolveOld: (value: unknown) => void = () => undefined;
  const advanced = getFilteredCatalog as jest.Mock;
  advanced
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveOld = resolve;
        })
    )
    .mockImplementation(async (_type, filters, start) => {
      if (start) return data('下一页');
      if (!filters.year) return data('不限条件');
      return filters.genre ? data('新结果', true) : data('筛选中');
    });
  render(<DoubanPage />);
  await screen.findByText('热门剧集');
  expect(getDoubanCategories).toHaveBeenCalledWith(
    expect.objectContaining({ category: 'tv', type: 'tv' })
  );
  fireEvent.click(screen.getByText('全部剧集'));
  await waitFor(() => expect(advanced).toHaveBeenCalledTimes(1));
  await select('年代', '2019');
  await select('排序', '近期热度');
  await select('平台', 'Netflix');
  await select('类型', '剧情');
  await screen.findByText('新结果');
  const region = screen.getByLabelText('地区');
  fireEvent.keyDown(region, { key: 'ArrowDown' });
  const menu = await screen.findByRole('listbox');
  expect(region.getAttribute('aria-expanded')).toBe('true');
  fireEvent.keyDown(menu, { key: 'Escape' });
  expect(region.getAttribute('aria-expanded')).toBe('false');
  resolveOld(data('过时结果'));
  fireEvent.click(screen.getByText('加载更多'));
  await screen.findByText('下一页');
  expect(screen.queryByText('过时结果')).toBeNull();
  expect(screen.getByText('新结果')).toBeTruthy();
  expect(advanced).toHaveBeenLastCalledWith(
    'tv',
    expect.objectContaining({
      platform: 'Netflix',
      genre: '剧情',
      year: '2019',
      sort: 'U',
    }),
    25,
    25
  );
  fireEvent.click(screen.getByText('重置筛选'));
  await screen.findByText('不限条件');
  expect(advanced).toHaveBeenLastCalledWith(
    'tv',
    expect.objectContaining({ platform: '', genre: '', year: '', sort: '' }),
    0,
    25
  );
  expect(screen.queryByText('下一页')).toBeNull();
});

it('热门综艺按韩国地区和近期热度翻页，切回国外恢复原分类', async () => {
  params.mockReturnValue(new URLSearchParams({ type: 'show' }));
  const advanced = getFilteredCatalog as jest.Mock;
  advanced
    .mockResolvedValueOnce({
      code: 200,
      list: [{ id: '1', title: '韩国综艺' }],
      hasMore: true,
    })
    .mockResolvedValueOnce({ code: 200, list: [], hasMore: false });
  (getDoubanCategories as jest.Mock).mockResolvedValueOnce({
    code: 200,
    list: [{ id: '2', title: '国外综艺' }],
  });
  render(<DoubanPage />);
  fireEvent.click(screen.getByText('韩国'));
  await screen.findByText('韩国综艺');
  const hot = expect.objectContaining({ region: '韩国', sort: 'U' });
  expect(advanced).toHaveBeenCalledWith('show', hot, 0, 25);
  fireEvent.click(screen.getByText('加载更多'));
  await screen.findByText('已加载全部内容');
  expect(advanced).toHaveBeenLastCalledWith('show', hot, 25, 25);
  fireEvent.click(screen.getByText('国外'));
  await screen.findByText('国外综艺');
  expect(getDoubanCategories).toHaveBeenLastCalledWith(
    expect.objectContaining({
      category: 'show',
      type: 'show_foreign',
      pageStart: 0,
    })
  );
  expect(screen.queryByText('韩国综艺')).toBeNull();
});

it('动漫默认展示本地当天日历，支持切换星期、番剧和剧场版', async () => {
  params.mockReturnValue(new URLSearchParams({ type: 'anime' }));
  const week = Object.fromEntries(
    Array.from({ length: 7 }, (_, i) => [
      i + 1,
      [{ id: 'bgm:' + i, title: '每日动画' + (i + 1) }],
    ])
  );
  global.fetch = jest
    .fn()
    .mockResolvedValue({ ok: true, json: async () => week });
  const advanced = getFilteredCatalog as jest.Mock;
  advanced.mockImplementation(async (type: string) => ({
    code: 200,
    list: [{ id: '1', title: type === 'anime' ? '番剧结果' : '动画电影' }],
  }));
  render(<DoubanPage />);
  const day = new Date().getDay() || 7;
  await screen.findByText('每日动画' + day);
  expect(global.fetch).toHaveBeenCalledWith('/api/bangumi/calendar');
  fireEvent.click(screen.getByText(day === 1 ? '周日' : '周一'));
  await screen.findByText(day === 1 ? '每日动画7' : '每日动画1');
  expect(screen.queryByText('加载更多')).toBeNull();
  fireEvent.click(screen.getByText('番剧'));
  await select('类型', '奇幻');
  await select('平台', 'Netflix');
  await screen.findByText('番剧结果');
  expect(advanced).toHaveBeenLastCalledWith(
    'anime',
    expect.objectContaining({ genre: '奇幻', platform: 'Netflix' }),
    0,
    25
  );
  fireEvent.click(screen.getByText('剧场版'));
  await screen.findByText('动画电影');
  expect(screen.queryByLabelText('平台')).toBeNull();
  expect(advanced).toHaveBeenLastCalledWith(
    'anime-film',
    expect.objectContaining({ platform: '' }),
    0,
    25
  );
});
