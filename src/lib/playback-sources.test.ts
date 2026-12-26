import { loadPlaybackSources } from './playback-sources';

const request = {
  title: '测试片',
  year: '2024',
  source: 'a',
  id: '11',
  type: 'movie',
  query: '',
};
const first = {
  title: '测试片',
  year: '2024',
  source: 'a',
  id: '11',
  episodes: ['1.m3u8'],
  source_name: '同名源',
  poster: '',
};
const second = { ...first, source: 'b' };
const ok = (data: unknown) => ({ ok: true, json: async () => data });

describe('播放页换源', () => {
  const originalFetch = global.fetch;
  const mockFetch = jest.fn();
  beforeEach(() => {
    global.fetch = mockFetch.mockReset();
  });
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('同名不同 key 的源都保留，当前源优先，排除不同年份、剧集和空地址', async () => {
    mockFetch.mockResolvedValue(
      ok({
        results: [
          second,
          second,
          first,
          { ...first, source: 'c', year: '2012' },
          { ...first, source: 'd', episodes: ['1', '2'] },
          { ...first, source: 'e', episodes: [] },
          { ...first, source: 'f', title: '测试片续集' },
        ],
      })
    );
    expect(await loadPlaybackSources(request)).toEqual([first, second]);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('补查当前源详情时保留已经搜到的其他源', async () => {
    mockFetch
      .mockResolvedValueOnce(ok({ results: [second] }))
      .mockResolvedValueOnce(ok(first));
    expect(await loadPlaybackSources(request)).toEqual([first, second]);
    expect(mockFetch).toHaveBeenLastCalledWith('/api/detail?source=a&id=11', {
      cache: 'no-store',
    });
  });

  it('旧收藏片名带分类时，按详情中的原始片名补搜', async () => {
    mockFetch
      .mockResolvedValueOnce(ok({ results: [] }))
      .mockResolvedValueOnce(ok(first))
      .mockResolvedValueOnce(ok({ results: [first, second] }));
    expect(
      await loadPlaybackSources({ ...request, title: '测试片 剧情片' })
    ).toEqual([first, second]);
    expect(mockFetch.mock.calls[2][0]).toBe(
      '/api/search?q=' + encodeURIComponent(first.title)
    );
  });

  it('当前源详情失败时仍有可选源', async () => {
    mockFetch
      .mockResolvedValueOnce(ok({ results: [second] }))
      .mockRejectedValueOnce(new Error('offline'));
    expect(await loadPlaybackSources(request)).toEqual([second]);
  });

  it('从目录进入也能获得同片的全部匹配源', async () => {
    mockFetch.mockResolvedValue(ok({ results: [first, second] }));
    expect(
      await loadPlaybackSources({ ...request, source: '', id: '' })
    ).toEqual([first, second]);
  });

  it('搜索接口不可用时仍能显示指定源', async () => {
    mockFetch
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce(ok(first));
    expect(await loadPlaybackSources(request)).toEqual([first]);
  });
});
