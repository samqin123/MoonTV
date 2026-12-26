import type { DoubanItem, DoubanResult } from './types';

export const weekdays = [
  '周一',
  '周二',
  '周三',
  '周四',
  '周五',
  '周六',
  '周日',
];

interface BangumiDay {
  weekday: { id: number };
  items: {
    id: number;
    name: string;
    name_cn?: string;
    type: number;
    air_date?: string;
    images?: {
      large?: string;
      common?: string;
      medium?: string;
      small?: string;
    };
    rating?: { score?: number };
  }[];
}

type Week = Record<number, DoubanItem[]>;

export function parseCalendar(days: BangumiDay[]): Week {
  if (!Array.isArray(days) || !days.length) throw new Error('无效的番剧日历');
  const week: Week = {};
  for (const day of days) {
    const id = day.weekday.id;
    if (!Number.isInteger(id) || id < 1 || id > 7) continue;
    week[id] = day.items.flatMap((item) => {
      const title = item.name_cn?.trim() || item.name?.trim();
      if (!item.id || item.type !== 2 || !title) return [];
      const images = item.images;
      const poster =
        images?.common ||
        images?.large ||
        images?.medium ||
        images?.small ||
        '';
      return [
        {
          id: 'bgm:' + item.id,
          title,
          poster: poster.replace(/^http:\/\//i, 'https://'),
          rate: item.rating?.score ? item.rating.score.toFixed(1) : '',
          year: item.air_date?.match(/^\d{4}/)?.[0] || '',
        },
      ];
    });
  }
  return week;
}

export async function getAnimeDay(day: number): Promise<DoubanResult> {
  const response = await fetch('/api/bangumi/calendar');
  if (!response.ok) throw new Error('番剧日历暂时不可用');
  const week: Week = await response.json();
  if (!Array.isArray(week[day])) throw new Error('番剧日历缺少当日数据');
  return { code: 200, message: '获取成功', list: week[day], hasMore: false };
}
