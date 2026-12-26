import {
  extractEpisodesFromPlayUrl,
  mapApiVideoItem,
} from '../downstreamMapper';
import { cleanHtmlTags } from '../text';

describe('downstreamMapper', () => {
  describe('extractEpisodesFromPlayUrl', () => {
    it('空值返回空数组', () => {
      expect(extractEpisodesFromPlayUrl()).toEqual([]);
      expect(extractEpisodesFromPlayUrl('')).toEqual([]);
    });

    it('按 $$$ 分播放源并取匹配最多的源', () => {
      const playUrl = [
        '第1集$https://a.com/1.m3u8#第2集$https://a.com/2.m3u8',
        'HD$https://b.com/movie.m3u8',
        '第1集$https://c.com/1.m3u8#第2集$https://c.com/2.m3u8#第3集$https://c.com/3.m3u8',
      ].join('$$$');
      expect(extractEpisodesFromPlayUrl(playUrl)).toEqual([
        'https://c.com/1.m3u8',
        'https://c.com/2.m3u8',
        'https://c.com/3.m3u8',
      ]);
    });

    it('去重、去 $ 前缀并截断括号后缀', () => {
      const playUrl =
        '第1集$https://a.com/1.m3u8#第1集$https://a.com/1.m3u8#第2集$https://a.com/2.m3u8(HD)';
      expect(extractEpisodesFromPlayUrl(playUrl)).toEqual([
        'https://a.com/1.m3u8',
        'https://a.com/2.m3u8',
      ]);
    });
  });

  describe('mapApiVideoItem', () => {
    const site = { key: 'demo', name: '演示资源' };

    it('映射完整字段', () => {
      const result = mapApiVideoItem(
        {
          vod_id: 123,
          vod_name: '  流浪  地球  ',
          vod_pic: 'https://a.com/p.jpg',
          vod_play_url: 'HD$https://a.com/m.m3u8',
          vod_class: '科幻',
          vod_year: '2019',
          vod_content: '<p>简介&nbsp;内容</p>',
          vod_douban_id: 26266893,
          type_name: '科幻片',
        },
        site
      );
      expect(result).toEqual({
        id: '123',
        title: '流浪 地球',
        poster: 'https://a.com/p.jpg',
        episodes: ['https://a.com/m.m3u8'],
        source: 'demo',
        source_name: '演示资源',
        class: '科幻',
        year: '2019',
        desc: '简介 内容',
        type_name: '科幻片',
        douban_id: 26266893,
      });
    });

    it('缺省字段使用兜底值', () => {
      const result = mapApiVideoItem({ vod_id: 'x' }, site);
      expect(result.id).toBe('x');
      expect(result.title).toBe('');
      expect(result.poster).toBe('');
      expect(result.episodes).toEqual([]);
      expect(result.year).toBe('unknown');
      expect(result.desc).toBe('');
    });

    it('年份无四位数字时为空串', () => {
      expect(
        mapApiVideoItem({ vod_id: 1, vod_year: '未知年份' }, site).year
      ).toBe('');
    });
  });

  describe('cleanHtmlTags', () => {
    it('将标签转成换行并清理空白与 &nbsp;', () => {
      expect(cleanHtmlTags('<p>hello</p><p>world&nbsp;!</p>')).toBe(
        'hello\nworld !'
      );
      expect(cleanHtmlTags('')).toBe('');
      expect(cleanHtmlTags('  a   b  ')).toBe('a b');
    });
  });
});
