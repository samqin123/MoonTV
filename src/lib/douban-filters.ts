import type { DoubanResult } from './types';

export type Catalog = 'movie' | 'tv' | 'show' | 'anime';
export type RecommendationType = Catalog | 'anime-film';
export const emptyFilters = {
  genre: '',
  region: '',
  year: '',
  platform: '',
  sort: '',
};
export type CatalogFilters = typeof emptyFilters;

export const genres = {
  movie:
    '剧情 喜剧 动作 爱情 科幻 动画 悬疑 犯罪 惊悚 恐怖 冒险 奇幻 历史 战争 音乐 歌舞 传记 武侠 家庭 灾难 西部 纪录片 短片'.split(
      ' '
    ),
  tv: '剧情 喜剧 爱情 悬疑 犯罪 古装 家庭 科幻 动作 奇幻 武侠 动画 冒险 惊悚 恐怖 历史 战争 传记 音乐 纪录片'.split(
    ' '
  ),
  show: ['真人秀', '脱口秀', '音乐', '歌舞'],
  anime:
    '热血 奇幻 冒险 科幻 喜剧 治愈 日常 校园 运动 悬疑 青春 恋爱 搞笑 国漫'.split(
      ' '
    ),
  'anime-film':
    '奇幻 冒险 科幻 喜剧 治愈 青春 爱情 动作 家庭 儿童 音乐 定格动画'.split(
      ' '
    ),
};
export const regions =
  '华语 欧美 中国大陆 中国香港 中国台湾 日本 韩国 美国 英国 法国 德国 意大利 西班牙 泰国 印度 俄罗斯 加拿大 澳大利亚 丹麦 瑞典 爱尔兰 巴西'.split(
    ' '
  );
export const platforms =
  '腾讯视频 爱奇艺 优酷 芒果TV 湖南卫视 Netflix HBO BBC NHK CBS NBC tvN'.split(
    ' '
  );
const decades = [
  '2020年代',
  '2010年代',
  '2000年代',
  '90年代',
  '80年代',
  '70年代',
  '60年代',
  '更早',
];

export function getPeriods(): string[] {
  // Cloudflare 在模块初始化时可能返回 1970 年。渲染和请求校验时统一按北京时间计算。
  const year = new Date(Date.now() + 8 * 60 * 60 * 1000).getUTCFullYear();
  return [
    ...Array.from({ length: year - 2018 }, (_, i) => String(year - i)),
    ...decades,
  ];
}

export function recommendationUrl(
  type: RecommendationType,
  filters: CatalogFilters,
  start: number,
  limit: number
) {
  const { genre, region, year, platform, sort } = filters;
  const animation = type === 'anime' || type === 'anime-film';
  const movie = type === 'movie' || type === 'anime-film';
  if (
    !Object.prototype.hasOwnProperty.call(genres, type) ||
    !Number.isSafeInteger(start) ||
    start < 0 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    (genre && !genres[type].includes(genre)) ||
    (region && !regions.includes(region)) ||
    (year && !getPeriods().includes(year)) ||
    (platform && (movie || !platforms.includes(platform))) ||
    !['', 'U', 'R', 'S'].includes(sort)
  ) {
    throw new Error('无效的筛选条件');
  }
  const format = type === 'show' ? '综艺' : movie ? '' : '电视剧';
  const category = animation ? '动画' : genre;
  const selected = {
    类型: category,
    形式: format || undefined,
    地区: region || undefined,
  };
  const tags = [category || format, animation && genre, region, year, platform]
    .filter(Boolean)
    .join(',');
  const params = new URLSearchParams({
    refresh: '0',
    start: String(start),
    count: String(limit),
    selected_categories: JSON.stringify(selected),
    uncollect: 'false',
    score_range: '0,10',
    // 综合排序下空标签会返回含片单的短推荐流，指定“电影”才能获取完整分页列表。
    tags: type === 'movie' && !sort && !tags ? '电影' : tags,
  });
  if (sort) params.set('sort', sort);
  return (
    'https://m.douban.com/rexxar/api/v2/' +
    (movie ? 'movie' : 'tv') +
    '/recommend?' +
    params
  );
}

export interface RecommendationFeed {
  items: Array<{
    type: string;
    title: string;
    id: string;
    year?: string;
    card_subtitle?: string;
    pic?: { normal?: string; large?: string };
    rating?: { value?: number };
  }>;
  total?: number;
}

export function recommendationResult(
  data: RecommendationFeed,
  start: number,
  limit: number
): DoubanResult {
  const list = data.items
    .filter(
      (item) =>
        (item.type === 'movie' || item.type === 'tv') && item.id && item.title
    )
    .map((item) => ({
      id: String(item.id),
      title: item.title,
      poster: item.pic?.normal || item.pic?.large || '',
      year: String(item.year || item.card_subtitle?.match(/\d{4}/)?.[0] || ''),
      rate: item.rating?.value ? Number(item.rating.value).toFixed(1) : '',
    }));
  // 分页偏移量包含豆瓣插入的非影视条目。
  const hasMore =
    data.items.length >= limit &&
    (!data.total || start + data.items.length < data.total);
  return { code: 200, message: '获取成功', list, hasMore };
}
