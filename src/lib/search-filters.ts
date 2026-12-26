import type { SearchResult } from './types';

export const defaultSearchFilters = {
  source: '',
  title: '',
  year: '',
  order: '',
};

const titleKey = (value: string) => value.replace(/\s+/g, '').toLowerCase();
const yearKey = (value: string) => (/^\d{4}$/.test(value) ? value : 'unknown');
const byLabel = (a: { label: string }, b: { label: string }) =>
  a.label.localeCompare(b.label, 'zh-CN');

export function searchChoices(results: SearchResult[]) {
  const sources = new Map<string, string>();
  const titles = new Map<string, string>();
  const years = new Set<string>();
  for (const item of results) {
    sources.set(item.source, item.source_name || item.source);
    titles.set(titleKey(item.title), item.title);
    years.add(yearKey(item.year));
  }
  const names = new Map<string, number>();
  sources.forEach((name) => names.set(name, (names.get(name) || 0) + 1));
  return {
    sources: Array.from(sources, ([value, name]) => ({
      value,
      label: names.get(name) === 1 ? name : name + '（' + value + '）',
    })).sort(byLabel),
    titles: Array.from(titles, ([value, label]) => ({ value, label })).sort(
      byLabel
    ),
    years: Array.from(years)
      .sort((a, b) => (Number(b) || 0) - (Number(a) || 0))
      .map((value) => ({
        value,
        label: value === 'unknown' ? '年份未知' : value,
      })),
  };
}

// 先筛选各条源记录再聚合，保证卡片的封面、播放源等都来自选中范围。
export function filterSearch(
  results: SearchResult[],
  query: string,
  filters: typeof defaultSearchFilters
) {
  const exact = titleKey(query);
  const filtered = results.filter(
    (item) =>
      (!filters.source || item.source === filters.source) &&
      (!filters.year || yearKey(item.year) === filters.year) &&
      (!filters.title || titleKey(item.title) === filters.title)
  );
  return filtered.sort((a, b) => {
    const relevance =
      Number(titleKey(b.title) === exact) - Number(titleKey(a.title) === exact);
    if (!filters.order && relevance) return relevance;
    const left = yearKey(a.year),
      right = yearKey(b.year);
    if (left !== right) {
      if (left === 'unknown') return 1;
      if (right === 'unknown') return -1;
      return filters.order === 'asc'
        ? Number(left) - Number(right)
        : Number(right) - Number(left);
    }
    return relevance || a.title.localeCompare(b.title, 'zh-CN');
  });
}

export function groupSearch(items: SearchResult[]) {
  const groups = new Map<string, SearchResult[]>();
  for (const item of items) {
    const key = JSON.stringify([
      titleKey(item.title),
      yearKey(item.year),
      item.episodes.length === 1,
    ]);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return Array.from(groups.entries());
}
