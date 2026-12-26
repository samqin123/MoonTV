import { parseCalendar } from './anime-calendar';
import { emptyFilters, recommendationUrl } from './douban-filters';

it('按星期保留动画，优先中文标题，使用 HTTPS 海报并允许无图条目', () => {
  const anime = {
    id: 42,
    name: '原名',
    name_cn: '中文片名',
    type: 2,
    images: { common: 'http://lain.bgm.tv/poster.jpg' },
    rating: { score: 8 },
    air_date: '2024-05-03',
  };
  const week = parseCalendar([
    {
      weekday: { id: 7 },
      items: [
        anime,
        { ...anime, type: 1 },
        { ...anime, id: 43, name_cn: '', images: undefined },
      ],
    },
  ]);
  expect(week[7]).toHaveLength(2);
  expect(week[7][0]).toEqual({
    title: '中文片名',
    id: 'bgm:42',
    year: '2024',
    rate: '8.0',
    poster: 'https://lain.bgm.tv/poster.jpg',
  });
  expect(week[7][1]).toMatchObject({ title: '原名', poster: '' });
});

it('番剧和剧场版始终限定动画类型，剧场版不接受平台', () => {
  const tv = new URL(
    recommendationUrl(
      'anime',
      { ...emptyFilters, genre: '奇幻', region: '日本' },
      0,
      25
    )
  );
  expect(tv.pathname).toContain('/tv/recommend');
  expect(tv.searchParams.get('tags')).toBe('动画,奇幻,日本');
  expect(
    JSON.parse(tv.searchParams.get('selected_categories') || '{}')
  ).toMatchObject({ 类型: '动画', 形式: '电视剧' });
  const film = new URL(recommendationUrl('anime-film', emptyFilters, 0, 25));
  expect(film.pathname).toContain('/movie/recommend');
  expect(film.searchParams.get('tags')).toBe('动画');
  expect(() =>
    recommendationUrl(
      'anime-film',
      { ...emptyFilters, platform: 'Netflix' },
      0,
      25
    )
  ).toThrow();
});
