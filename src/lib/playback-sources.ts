import type { SearchResult } from './types';

interface PlaybackRequest {
  title: string;
  year: string;
  type: string;
  query: string;
  source: string;
  id: string;
}

const normalize = (title: string) => title.replace(/\s+/g, '').toLowerCase();

async function search(query: string): Promise<SearchResult[]> {
  if (!query) return [];
  const response = await fetch('/api/search?q=' + encodeURIComponent(query), {
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('搜索失败');
  const data = await response.json();
  return data.results;
}

async function getDetail(
  source: string,
  id: string
): Promise<SearchResult | null> {
  const params = new URLSearchParams({ source, id });
  const response = await fetch('/api/detail?' + params, { cache: 'no-store' });
  return response.ok ? response.json() : null;
}

// 播放记录指定的源可能不在本次搜索中。详情只补充当前源，保留其他匹配结果。
export async function loadPlaybackSources(request: PlaybackRequest) {
  const { source, id, year, type } = request;
  const isCurrent = (item: SearchResult) =>
    item.source === source && item.id === id;
  const query = (request.query || request.title).trim();
  let results: SearchResult[];
  try {
    results = await search(query);
  } catch (error) {
    if (!source || !id) throw error;
    results = [];
  }
  let current = results.find(isCurrent);
  if (source && id && !current?.episodes.length) {
    current = (await getDetail(source, id).catch(() => null)) ?? current;
  }

  // 旧版非聚合卡片会把分类拼进收藏和播放链接，用当前源返回的真实片名恢复。
  const title = current?.title.trim() || request.title.trim() || query;
  const targetYear = /^\d{4}$/.test(year) ? year : current?.year;
  const matches = (item: SearchResult) =>
    normalize(item.title) === normalize(title) &&
    (!targetYear || targetYear === 'unknown' || item.year === targetYear) &&
    (!type ||
      (type === 'tv' && item.episodes.length > 1) ||
      (type === 'movie' && item.episodes.length === 1));

  const sources = new Map<string, SearchResult>();
  function include(item: SearchResult) {
    if (item.episodes.length)
      sources.set(JSON.stringify([item.source, item.id]), item);
  }
  if (current) include(current);
  results.filter(matches).forEach(include);
  if (sources.size <= 1 && title && normalize(title) !== normalize(query)) {
    const exactResults = await search(title).catch(() => []);
    exactResults.filter(matches).forEach(include);
  }
  return Array.from(sources.values());
}
