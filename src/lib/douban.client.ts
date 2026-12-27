import {
  CatalogFilters,
  RecommendationFeed,
  recommendationResult,
  RecommendationType,
  recommendationUrl,
} from './douban-filters';
import { dataProxyUrl } from './douban-proxy.client';
import { DoubanResult } from './types';

interface DoubanCategoriesParams {
  kind: 'tv' | 'movie';
  category: string;
  type: string;
  pageLimit?: number;
  pageStart?: number;
}

interface DoubanCategoryApiResponse {
  total: number;
  items: Array<{
    id: string;
    title: string;
    card_subtitle: string;
    pic: {
      large: string;
      normal: string;
    };
    rating: {
      value: number;
    };
  }>;
}

// CDN 和自定义代理失败时回到同一个本站接口，保留服务端既有 TMDB 备用策略。
async function loadCatalog(
  target: string | null,
  local: string,
  parse: (data: unknown) => DoubanResult
): Promise<DoubanResult> {
  const url = target && (await dataProxyUrl(target));
  if (url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
        referrerPolicy: 'no-referrer',
      });
      if (response.ok) {
        const result = parse(await response.json());
        if (
          result.list.every((item) => item.id && typeof item.title === 'string')
        )
          return result;
      }
    } catch {
      // 超时、跨域失败或响应格式错误时，继续请求本站。
    } finally {
      clearTimeout(timer);
    }
  }
  const response = await fetch(local);
  if (!response.ok) throw new Error('获取豆瓣数据失败');
  return response.json();
}

export function getFilteredCatalog(
  type: RecommendationType,
  filters: CatalogFilters,
  start: number,
  limit: number
): Promise<DoubanResult> {
  const params = new URLSearchParams({
    mode: 'filter',
    type,
    start: String(start),
    limit: String(limit),
  });
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  return loadCatalog(
    recommendationUrl(type, filters, start, limit),
    '/api/douban/categories?' + params,
    (data) => recommendationResult(data as RecommendationFeed, start, limit)
  );
}

export function getDoubanCategories({
  kind,
  category,
  type,
  pageLimit = 20,
  pageStart = 0,
}: DoubanCategoriesParams): Promise<DoubanResult> {
  const params = new URLSearchParams({
    category,
    type,
    limit: String(pageLimit),
    start: String(pageStart),
  });
  return loadCatalog(
    'https://m.douban.com/rexxar/api/v2/subject/recent_hot/' +
      kind +
      '?' +
      params,
    '/api/douban/categories?kind=' + kind + '&' + params,
    (data) => ({
      code: 200,
      message: '获取成功',
      list: (data as DoubanCategoryApiResponse).items.map((item) => ({
        id: String(item.id ?? ''),
        title: item.title,
        poster: item.pic?.normal || item.pic?.large || '',
        rate: item.rating?.value ? item.rating.value.toFixed(1) : '',
        year: item.card_subtitle?.match(/\d{4}/)?.[0] || '',
      })),
    })
  );
}

interface DoubanListParams {
  tag: string;
  type: string;
  pageLimit?: number;
  pageStart?: number;
}

export function getDoubanList({
  tag,
  type,
  pageLimit = 20,
  pageStart = 0,
}: DoubanListParams): Promise<DoubanResult> {
  const params = new URLSearchParams({
    type,
    tag,
    sort: 'recommend',
    page_limit: String(pageLimit),
    page_start: String(pageStart),
  });
  const local = new URLSearchParams({
    tag,
    type,
    pageSize: String(pageLimit),
    pageStart: String(pageStart),
  });
  return loadCatalog(
    tag === 'top250'
      ? null
      : 'https://movie.douban.com/j/search_subjects?' + params,
    '/api/douban?' + local,
    (data) => {
      const { subjects } = data as {
        subjects: {
          id: string;
          title: string;
          cover?: string;
          rate?: string;
        }[];
      };
      return {
        code: 200,
        message: '获取成功',
        list: subjects.map((item) => ({
          id: String(item.id ?? ''),
          title: item.title,
          poster: item.cover || '',
          rate: item.rate || '',
          year: '',
        })),
      };
    }
  );
}
