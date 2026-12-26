import { filterAdsFromM3U8 } from '../hlsLoader';

describe('filterAdsFromM3U8', () => {
  it('移除 #EXT-X-DISCONTINUITY 行并保留其他内容', () => {
    const input = [
      '#EXTM3U',
      '#EXT-X-VERSION:3',
      '#EXTINF:4.0,',
      'seg1.ts',
      '#EXT-X-DISCONTINUITY',
      '#EXTINF:4.0,',
      'seg2.ts',
    ].join('\n');
    const output = filterAdsFromM3U8(input);
    expect(output).not.toContain('#EXT-X-DISCONTINUITY');
    expect(output).toContain('#EXTM3U');
    expect(output).toContain('seg1.ts');
    expect(output).toContain('seg2.ts');
    expect(output.split('\n')).toHaveLength(6);
  });

  it('空内容返回空字符串', () => {
    expect(filterAdsFromM3U8('')).toBe('');
  });
});
