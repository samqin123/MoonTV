import { cleanHtmlTags } from './text';
import type { SearchResult } from './types';

/** 苹果 CMS V10 视频列表项（只声明用到的字段） */
export interface RawApiVideoItem {
  vod_id: string | number;
  vod_name?: string;
  vod_pic?: string;
  vod_remarks?: string;
  vod_play_url?: string;
  vod_class?: string;
  vod_year?: string;
  vod_content?: string;
  vod_douban_id?: number;
  type_name?: string;
}

const M3U8_LINK_PATTERN = /\$(https?:\/\/[^"'\s]+?\.m3u8)/g;

/**
 * 从 vod_play_url 提取剧集 m3u8 链接：
 * 1. 按 `$$$` 分播放源，取匹配数量最多的一组作为主播放源
 * 2. 去重、去掉开头的 `$`，并截断链接后可能存在的 `(...)` 后缀
 */
export function extractEpisodesFromPlayUrl(playUrl?: string): string[] {
  if (!playUrl) return [];

  let episodes: string[] = [];
  playUrl.split('$$$').forEach((group) => {
    const matches = group.match(M3U8_LINK_PATTERN) || [];
    if (matches.length > episodes.length) {
      episodes = matches;
    }
  });

  return Array.from(new Set(episodes)).map((link) => {
    const withoutDollar = link.substring(1); // 去掉开头的 $
    const parenIndex = withoutDollar.indexOf('(');
    return parenIndex > 0
      ? withoutDollar.substring(0, parenIndex)
      : withoutDollar;
  });
}

/** 将资源站返回的原始条目映射为应用内统一的 SearchResult */
export function mapApiVideoItem(
  item: RawApiVideoItem,
  apiSite: { key: string; name: string }
): SearchResult {
  const year = item.vod_year
    ? item.vod_year.match(/\d{4}/)?.[0] || ''
    : 'unknown';

  return {
    id: String(item.vod_id),
    title: (item.vod_name || '').trim().replace(/\s+/g, ' '),
    poster: item.vod_pic || '',
    episodes: extractEpisodesFromPlayUrl(item.vod_play_url),
    source: apiSite.key,
    source_name: apiSite.name,
    class: item.vod_class,
    year,
    desc: cleanHtmlTags(item.vod_content || ''),
    type_name: item.type_name,
    douban_id: item.vod_douban_id,
  };
}
