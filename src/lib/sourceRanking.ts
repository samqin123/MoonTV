import type { SearchResult } from '@/lib/types';

export interface SourceTestResult {
  quality: string;
  loadSpeed: string;
  pingTime: number;
}

export interface SourceProbeSuccess {
  source: SearchResult;
  testResult: SourceTestResult;
}

export interface RankedSource extends SourceProbeSuccess {
  score: number;
}

const QUALITY_SCORES: Record<string, number> = {
  '4K': 100,
  '2K': 85,
  '1080p': 75,
  '720p': 60,
  '480p': 40,
  SD: 20,
};

/** 将速度字符串解析为 KB/s，无法解析或未知返回 0 */
export function parseSpeedKBps(loadSpeed: string): number {
  if (!loadSpeed || loadSpeed === '未知' || loadSpeed === '测量中...') return 0;
  const match = loadSpeed.match(/^([\d.]+)\s*(KB\/s|MB\/s)$/);
  if (!match) return 0;
  const value = parseFloat(match[1]);
  return match[2] === 'MB/s' ? value * 1024 : value;
}

/**
 * 计算播放源综合评分（0-100，保留两位小数）
 * - 分辨率 40%
 * - 下载速度 40%（基于最大速度线性映射，未知/无效给 30 分）
 * - 网络延迟 20%（基于延迟范围线性映射）
 */
export function calculateSourceScore(
  testResult: SourceTestResult,
  maxSpeed: number,
  minPing: number,
  maxPing: number
): number {
  let score = 0;

  // 分辨率评分 (40% 权重)
  const qualityScore = QUALITY_SCORES[testResult.quality] ?? 0;
  score += qualityScore * 0.4;

  // 下载速度评分 (40% 权重)
  let speedScore = 30;
  const speedStr = testResult.loadSpeed;
  if (speedStr !== '未知' && speedStr !== '测量中...') {
    const match = speedStr.match(/^([\d.]+)\s*(KB\/s|MB\/s)$/);
    if (match) {
      const value = parseFloat(match[1]);
      const speedKBps = match[2] === 'MB/s' ? value * 1024 : value;
      const speedRatio = speedKBps / Math.max(1, maxSpeed);
      speedScore = Math.min(100, Math.max(0, speedRatio * 100));
    }
  }
  score += speedScore * 0.4;

  // 网络延迟评分 (20% 权重)
  let pingScore = 0;
  const ping = testResult.pingTime;
  if (ping > 0) {
    if (maxPing === minPing) {
      pingScore = 100;
    } else {
      const pingRatio = (maxPing - ping) / (maxPing - minPing);
      pingScore = Math.min(100, Math.max(0, pingRatio * 100));
    }
  }
  score += pingScore * 0.2;

  return Math.round(score * 100) / 100;
}

/** 对测速成功的播放源按综合评分降序排序 */
export function rankSources(results: SourceProbeSuccess[]): RankedSource[] {
  if (results.length === 0) return [];

  const validSpeeds = results
    .map((result) => parseSpeedKBps(result.testResult.loadSpeed))
    .filter((speed) => speed > 0);
  const maxSpeed = validSpeeds.length > 0 ? Math.max(...validSpeeds) : 1024; // 默认 1MB/s 作为基准

  const validPings = results
    .map((result) => result.testResult.pingTime)
    .filter((ping) => ping > 0);
  const minPing = validPings.length > 0 ? Math.min(...validPings) : 50;
  const maxPing = validPings.length > 0 ? Math.max(...validPings) : 1000;

  return results
    .map((result) => ({
      ...result,
      score: calculateSourceScore(
        result.testResult,
        maxSpeed,
        minPing,
        maxPing
      ),
    }))
    .sort((a, b) => b.score - a.score);
}

/** 返回综合评分最高的播放源，无可用结果返回 null */
export function selectBestSource(
  results: SourceProbeSuccess[]
): SearchResult | null {
  const ranked = rankSources(results);
  return ranked[0]?.source ?? null;
}

/** 秒数格式化为 mm:ss 或 hh:mm:ss（0 返回 00:00） */
export function formatTime(seconds: number): string {
  if (seconds === 0) return '00:00';

  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = Math.round(seconds % 60);

  if (hours === 0) {
    return `${minutes.toString().padStart(2, '0')}:${remainingSeconds
      .toString()
      .padStart(2, '0')}`;
  }
  return `${hours.toString().padStart(2, '0')}:${minutes
    .toString()
    .padStart(2, '0')}:${remainingSeconds.toString().padStart(2, '0')}`;
}
