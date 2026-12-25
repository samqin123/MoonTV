import { DoubanResult } from '@/lib/types';

interface TmdbEntry {
  id: number;
  title?: string;
  name?: string;
  poster_path?: string | null;
  vote_average?: number;
  release_date?: string;
  first_air_date?: string;
}

// Only substitute categories with a corresponding TMDB selection.
export async function getTmdbCategoryFallback(
  kind: string,
  category: string,
  type: string,
  start: number,
  limit: number
): Promise<DoubanResult | null> {
  const token = process.env.TMDB_READ_ACCESS_TOKEN;
  if (
    !token ||
    !Number.isInteger(start) ||
    !Number.isInteger(limit) ||
    start < 0 ||
    limit < 1 ||
    limit > 100
  )
    return null;

  let endpoint: string;
  if (kind === 'movie' && category === '热门' && type === '全部') {
    endpoint = 'movie/popular';
  } else if (kind === 'tv' && category === 'tv' && type === 'tv') {
    endpoint = 'tv/popular';
  } else if (kind === 'tv' && category === 'show' && type === 'show') {
    endpoint = 'discover/tv';
  } else {
    return null;
  }

  const firstPage = Math.floor(start / 20) + 1;
  const lastPage = Math.floor((start + limit - 1) / 20) + 1;
  if (lastPage > 500) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const pages = await Promise.all(
      Array.from({ length: lastPage - firstPage + 1 }, async (_, index) => {
        const params = new URLSearchParams({
          language: 'zh-CN',
          page: String(firstPage + index),
          include_adult: 'false',
        });
        if (endpoint === 'discover/tv')
          params.set('with_genres', '10764|10767');
        const response = await fetch(
          `https://api.themoviedb.org/3/${endpoint}?${params}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: 'application/json',
            },
            signal: controller.signal,
          }
        );
        if (!response.ok) throw new Error('TMDB request failed');
        const data: { results?: TmdbEntry[] } = await response.json();
        return Array.isArray(data.results) ? data.results : [];
      })
    );
    const offset = start % 20;
    const entries = pages.flat().slice(offset, offset + limit);
    const list = entries.flatMap((item) => {
      const title = item.title || item.name;
      if (!title) return [];
      const path = item.poster_path;
      return [
        {
          id: `tmdb:${kind}:${item.id}`,
          title,
          poster:
            path && /^\/[A-Za-z0-9._-]+$/.test(path)
              ? `https://image.tmdb.org/t/p/w500${path}`
              : '',
          rate:
            typeof item.vote_average === 'number'
              ? item.vote_average.toFixed(1)
              : '',
          year: (item.release_date || item.first_air_date || '').slice(0, 4),
        },
      ];
    });
    return { code: 200, message: 'TMDB 备用数据', list };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
