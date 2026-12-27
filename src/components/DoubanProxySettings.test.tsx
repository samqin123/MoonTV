import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { defaults, imagePrefix } from '@/lib/douban-proxy';
import { readLocalRoutes, saveLocalRoutes } from '@/lib/douban-proxy.client';
import { getFallbackPoster } from '@/lib/tmdb-poster-client';

import { LocalProxySettings } from './DoubanProxySettings';
import VideoCard from './VideoCard';

jest.mock('next/navigation', () => ({ useRouter: () => ({}) }));
jest.mock('@/lib/db.client', () => ({}));
jest.mock('@/lib/tmdb-poster-client', () => ({ getFallbackPoster: jest.fn() }));
jest.mock(
  'next/image',
  () =>
    ({
      src,
      alt,
      onError,
    }: {
      src: string;
      alt: string;
      onError: () => void;
    }) =>
      (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} onError={onError} />
      )
);

beforeEach(() => saveLocalRoutes(defaults));
afterEach(() => {
  localStorage.clear();
  jest.clearAllMocks();
});

it('数据和封面选择相互独立，切换到跟随站点时清除对应覆盖', () => {
  render(<LocalProxySettings />);
  const data = screen.getByLabelText('豆瓣数据代理');
  const image = screen.getByLabelText('豆瓣图片代理');
  fireEvent.change(data, { target: { value: 'ali' } });
  fireEvent.change(image, { target: { value: 'tencent' } });
  expect(readLocalRoutes()).toMatchObject({ data: 'ali', image: 'tencent' });
  fireEvent.change(data, { target: { value: 'inherit' } });
  expect(readLocalRoutes()).toMatchObject({
    data: 'inherit',
    image: 'tencent',
  });
});

it('编辑自定义代理时不会向未输入完整的地址发请求', () => {
  render(<LocalProxySettings />);
  fireEvent.change(screen.getByLabelText('豆瓣图片代理'), {
    target: { value: 'custom' },
  });
  const input = screen.getByLabelText('豆瓣图片代理地址');
  const prefix = 'https://example.org/?url=';
  fireEvent.change(input, { target: { value: prefix } });
  expect(readLocalRoutes().image).toBe('inherit');
  fireEvent.blur(input);
  expect(readLocalRoutes()).toMatchObject({
    image: 'custom',
    imageUrl: prefix,
  });
});

it('豆瓣封面按 CDN、本站、TMDB 顺序重试，最终失败不会循环', async () => {
  const original = 'https://img9.doubanio.com/test.jpg';
  const tmdb = 'https://image.tmdb.org/test.jpg';
  (getFallbackPoster as jest.Mock).mockResolvedValue(tmdb);
  saveLocalRoutes({ ...defaults, image: 'ali' });
  render(
    <VideoCard from='douban' title='电影' poster={original} type='movie' />
  );
  const cover = () => screen.getByAltText('电影');
  expect(cover().getAttribute('src')).toBe(
    'https://img.doubanio.cmliussss.com/test.jpg'
  );
  fireEvent.error(cover());
  expect(cover().getAttribute('src')).toBe(
    imagePrefix + encodeURIComponent(original)
  );
  expect(getFallbackPoster).not.toHaveBeenCalled();
  fireEvent.error(cover());
  await waitFor(() => expect(cover().getAttribute('src')).toBe(tmdb));
  fireEvent.error(cover());
  expect(screen.queryByAltText('电影')).toBeNull();
  expect(getFallbackPoster).toHaveBeenCalledTimes(1);
});
