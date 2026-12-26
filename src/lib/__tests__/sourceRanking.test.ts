import type { SearchResult } from '@/lib/types';

import {
  calculateSourceScore,
  formatTime,
  parseSpeedKBps,
  rankSources,
  selectBestSource,
} from '../sourceRanking';

const makeSource = (source: string): SearchResult => ({
  id: '1',
  title: 'test',
  poster: '',
  episodes: ['https://example.com/1.m3u8'],
  source,
  source_name: source,
  year: '2026',
});

describe('sourceRanking', () => {
  it('parseSpeedKBps 解析 KB/s、MB/s 与未知值', () => {
    expect(parseSpeedKBps('500 KB/s')).toBe(500);
    expect(parseSpeedKBps('1.5 MB/s')).toBe(1536);
    expect(parseSpeedKBps('未知')).toBe(0);
    expect(parseSpeedKBps('测量中...')).toBe(0);
    expect(parseSpeedKBps('abc')).toBe(0);
  });

  it('calculateSourceScore 按分辨率/速度/延迟加权', () => {
    const best = calculateSourceScore(
      { quality: '1080p', loadSpeed: '2048 KB/s', pingTime: 10 },
      2048,
      10,
      100
    );
    const worst = calculateSourceScore(
      { quality: 'SD', loadSpeed: '10 KB/s', pingTime: 100 },
      2048,
      10,
      100
    );
    expect(best).toBe(90); // 75*0.4 + 100*0.4 + 100*0.2
    expect(
      calculateSourceScore(
        { quality: '4K', loadSpeed: '2048 KB/s', pingTime: 10 },
        2048,
        10,
        100
      )
    ).toBe(100);
    expect(worst).toBeLessThan(best);
    // 未知速度/未知质量仍有基础分：0*0.4 + 30*0.4 + 0 = 12
    expect(
      calculateSourceScore(
        { quality: '未知', loadSpeed: '未知', pingTime: 0 },
        1024,
        50,
        1000
      )
    ).toBe(12);
  });

  it('rankSources 按评分降序，selectBestSource 返回最高分源', () => {
    const results = [
      {
        source: makeSource('slow'),
        testResult: { quality: '480p', loadSpeed: '100 KB/s', pingTime: 200 },
      },
      {
        source: makeSource('fast'),
        testResult: { quality: '1080p', loadSpeed: '3 MB/s', pingTime: 20 },
      },
      {
        source: makeSource('mid'),
        testResult: { quality: '720p', loadSpeed: '1 MB/s', pingTime: 60 },
      },
    ];
    const ranked = rankSources(results);
    expect(ranked.map((r) => r.source.source)).toEqual(['fast', 'mid', 'slow']);
    expect(selectBestSource(results)?.source).toBe('fast');
    expect(selectBestSource([])).toBeNull();
  });

  it('formatTime 格式化秒数', () => {
    expect(formatTime(0)).toBe('00:00');
    expect(formatTime(65)).toBe('01:05');
    expect(formatTime(3725)).toBe('01:02:05');
  });
});
