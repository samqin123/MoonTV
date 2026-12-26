import {
  defaultSearchFilters,
  filterSearch,
  groupSearch,
  searchChoices,
} from './search-filters';

const movie = {
  id: '1',
  title: '远 山',
  source: 'one',
  source_name: '同名源',
  year: '2023',
  episodes: ['url'],
  poster: '',
};
const other = { ...movie, title: '远山', source: 'two' };
const items = [
  movie,
  other,
  { ...movie, id: '2', title: '远山之路', year: '2025' },
  { ...movie, id: '3', year: '' },
  { ...movie, id: '4', year: 'unknown' },
];

it('按源标识区别同名源，片名忽略空格，合并未知年份', () => {
  const choices = searchChoices(items);
  expect(choices.sources.map((s) => s.label)).toEqual([
    '同名源（one）',
    '同名源（two）',
  ]);
  expect(choices.years.map((y) => y.value)).toEqual([
    '2025',
    '2023',
    'unknown',
  ]);
  expect(choices.titles).toHaveLength(2);
  expect(
    filterSearch(items, '远山', {
      source: 'two',
      title: '远山',
      year: '2023',
      order: '',
    })
  ).toEqual([other]);
  expect(
    filterSearch(items, '远山', { ...defaultSearchFilters, year: 'unknown' })
  ).toHaveLength(2);
});

it('默认精确匹配优先，年份正逆序均将未知年份放在最后', () => {
  const sort = (order: string) =>
    filterSearch(items, '远山', { ...defaultSearchFilters, order });
  expect(sort('')[0].year).toBe('2023');
  expect(sort('desc').map((i) => i.year)).toEqual([
    '2025',
    '2023',
    '2023',
    '',
    'unknown',
  ]);
  expect(sort('asc').map((i) => i.year)).toEqual([
    '2023',
    '2023',
    '2025',
    '',
    'unknown',
  ]);
  expect(items[0]).toBe(movie);
});

it('同片同年按电影和剧集分开聚合', () => {
  const groups = groupSearch([
    movie,
    other,
    { ...movie, episodes: ['1', '2'] },
  ]);
  expect(groups).toHaveLength(2);
  expect(groups[0][1]).toEqual([movie, other]);
});
