import type { SearchResult } from '@/lib/types';

/**
 * 搜索原始结果排序：
 * 1. 标题与搜索词完全一致优先
 * 2. 年份新的优先（unknown 排后）
 * 3. 同年份按标题本地化排序
 */
export function sortSearchResults(
  results: SearchResult[],
  query: string
): SearchResult[] {
  const keyword = query.trim();
  return [...results].sort((a, b) => {
    const aExactMatch = a.title === keyword;
    const bExactMatch = b.title === keyword;

    if (aExactMatch && !bExactMatch) return -1;
    if (!aExactMatch && bExactMatch) return 1;

    if (a.year === b.year) {
      return a.title.localeCompare(b.title);
    }
    if (a.year === 'unknown' && b.year === 'unknown') return 0;
    if (a.year === 'unknown') return 1;
    if (b.year === 'unknown') return -1;
    return parseInt(a.year) > parseInt(b.year) ? -1 : 1;
  });
}

/**
 * 聚合搜索结果：按「标题（去空格）+ 年份 + 类型（单集=电影，多集=剧集）」分组，
 * 分组结果按「标题包含搜索词」优先、年份降序、key 升序排列。
 */
export function aggregateSearchResults(
  results: SearchResult[],
  query: string
): Array<[string, SearchResult[]]> {
  const map = new Map<string, SearchResult[]>();
  results.forEach((item) => {
    const key = `${item.title.replaceAll(' ', '')}-${item.year || 'unknown'}-${
      item.episodes.length === 1 ? 'movie' : 'tv'
    }`;
    const arr = map.get(key) || [];
    arr.push(item);
    map.set(key, arr);
  });

  const normalizedQuery = query.trim().replaceAll(' ', '');

  return Array.from(map.entries()).sort((a, b) => {
    // 标题包含搜索词的分组优先
    const aContains = a[1][0].title
      .replaceAll(' ', '')
      .includes(normalizedQuery);
    const bContains = b[1][0].title
      .replaceAll(' ', '')
      .includes(normalizedQuery);

    if (aContains && !bContains) return -1;
    if (!aContains && bContains) return 1;

    // 年份排序
    const aYear = a[1][0].year;
    const bYear = b[1][0].year;
    if (aYear === bYear) {
      return a[0].localeCompare(b[0]);
    }
    if (aYear === 'unknown' && bYear === 'unknown') return 0;
    if (aYear === 'unknown') return 1;
    if (bYear === 'unknown') return -1;
    return aYear > bYear ? -1 : 1;
  });
}
