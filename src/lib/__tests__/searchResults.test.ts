import type { SearchResult } from '@/lib/types';

import { aggregateSearchResults, sortSearchResults } from '../searchResults';

const make = (
  title: string,
  year = '2026',
  episodes = 1,
  source = 's'
): SearchResult => ({
  id: '1',
  title,
  poster: '',
  episodes: Array.from(
    { length: episodes },
    (_, i) => `https://e.com/${i}.m3u8`
  ),
  source,
  source_name: source,
  year,
});

describe('searchResults', () => {
  it('sortSearchResults：标题完全一致优先，年份降序，unknown 排后', () => {
    const items = [
      make('流浪地球2', '2023'),
      make('流浪地球', '2019'),
      make('流浪地球', 'unknown'),
      make('其他', '2025'),
    ];
    const sorted = sortSearchResults(items, '流浪地球');
    expect(sorted[0].title).toBe('流浪地球');
    expect(sorted[0].year).toBe('2019');
    expect(sorted[1]).toEqual(
      expect.objectContaining({ title: '流浪地球', year: 'unknown' })
    );
    expect(sorted[2]).toEqual(
      expect.objectContaining({ title: '其他', year: '2025' })
    );
    expect(sorted[3]).toEqual(
      expect.objectContaining({ title: '流浪地球2', year: '2023' })
    );
  });

  it('sortSearchResults 不修改原数组', () => {
    const items = [make('b', '2020'), make('a', '2020')];
    const snapshot = items.map((i) => i.title);
    sortSearchResults(items, 'x');
    expect(items.map((i) => i.title)).toEqual(snapshot);
  });

  it('aggregateSearchResults 按标题（去空格）+年份+电影/剧集分组', () => {
    const items = [
      make('流浪 地球', '2019', 1, 'a'),
      make('流浪地球', '2019', 1, 'b'),
      make('流浪地球', '2019', 26, 'c'),
      make('流浪地球', '2023', 1, 'd'),
    ];
    const groups = aggregateSearchResults(items, '流浪地球');
    expect(groups).toHaveLength(3);
    const counts = groups.map(([, g]) => g.length).sort();
    expect(counts).toEqual([1, 1, 2]);

    // 包含搜索词的分组优先，年份新的在前
    expect(groups[0][1][0].year).toBe('2023');
    expect(groups[1][1][0].year).toBe('2019');
  });

  it('aggregateSearchResults 对包含搜索词的分组优先', () => {
    const items = [make('完全无关', '2026'), make('流浪地球', '2019')];
    const groups = aggregateSearchResults(items, '流浪地球');
    expect(groups[0][1][0].title).toBe('流浪地球');
    expect(groups[1][1][0].title).toBe('完全无关');
  });
});
