import { fireEvent, render, screen } from '@testing-library/react';

import { deletePlayRecord, isFavorited, saveFavorite } from '@/lib/db.client';

import VideoCard from './VideoCard';

jest.mock('next/image', () => () => null);
jest.mock('@/lib/db.client', () => ({
  generateStorageKey: jest.fn(),
  subscribeToDataUpdates: jest.fn(),
  isFavorited: jest.fn(),
  saveFavorite: jest.fn(),
  deletePlayRecord: jest.fn(),
}));

beforeEach(() => {
  (isFavorited as jest.Mock).mockResolvedValue(false);
});

const item = {
  id: '1+2',
  title: '云 & 风',
  year: '2024',
  source: 'a&b',
  source_name: '甲',
  poster: '/poster.jpg',
};

function playback() {
  const link = screen.getByRole('link', {
    name: item.title,
  }) as HTMLAnchorElement;
  const url = new URL(link.href);
  expect(url.pathname).toBe('/play');
  return Object.fromEntries(url.searchParams);
}

it('继续观看保留播放参数，独立操作不嵌套在链接中', async () => {
  const onDelete = jest.fn();
  render(
    <VideoCard
      {...item}
      from='playrecord'
      query='云'
      type='tv'
      onDelete={onDelete}
    />
  );
  expect(playback()).toEqual({
    title: item.title,
    source: item.source,
    id: item.id,
    year: item.year,
    stitle: '云',
    stype: 'tv',
  });
  for (const name of ['收藏', '删除播放记录']) {
    const button = await screen.findByRole('button', { name });
    expect(button.closest('a')).toBeNull();
    fireEvent.click(button);
  }
  await screen.findByRole('button', { name: '取消收藏' });
  expect(saveFavorite).toHaveBeenCalledTimes(1);
  expect(deletePlayRecord).toHaveBeenCalledWith(item.source, item.id);
  expect(onDelete).toHaveBeenCalledTimes(1);
});

it('豆瓣条目与播放链接独立，聚合结果保留优选参数', async () => {
  const { rerender } = render(
    <VideoCard {...item} from='douban' type='movie' douban_id='123' />
  );
  expect(playback()).toEqual({
    title: item.title,
    year: item.year,
    stype: 'movie',
  });
  expect(
    screen.getByRole('link', { name: '查看豆瓣条目' }).getAttribute('href')
  ).toBe('https://movie.douban.com/subject/123');
  rerender(
    <VideoCard from='search' items={[{ ...item, episodes: ['url'] }]} />
  );
  expect(playback()).toMatchObject({
    source: item.source,
    id: item.id,
    prefer: 'true',
    stype: 'movie',
  });
  await screen.findByRole('link', { name: item.title });
});
