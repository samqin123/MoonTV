/**
 * 图片代理 URL 安全校验（Edge Runtime 无法做 DNS 解析，只能基于主机名与 IP 字面量校验，防 SSRF）
 */

// 内网 / 元数据 / 本机地址黑名单
const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'metadata',
  'metadata.google.internal',
  'instance-data',
  '169.254.169.254',
]);

export function isPrivateIPv4(host: string): boolean {
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b, c, d] = m.slice(1).map(Number);
  if ([a, b, c, d].some((n) => n < 0 || n > 255)) return true; // 非法地址直接拒绝
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true;
  return false;
}

export function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (BLOCKED_HOSTNAMES.has(host)) return true;
  if (
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localdomain')
  ) {
    return true;
  }
  if (isPrivateIPv4(host)) return true;
  // IPv6 本机 / 链路本地 / 唯一本地地址
  if (host.includes(':')) {
    if (host === '::1' || host === '::') return true;
    if (
      host.startsWith('fe8') ||
      host.startsWith('fe9') ||
      host.startsWith('fea') ||
      host.startsWith('feb')
    ) {
      return true;
    }
    if (host.startsWith('fc') || host.startsWith('fd')) return true;
  }
  return false;
}

/** 校验并返回合法的远程图片 URL（仅 http/https、无凭据、非内网地址），不合法返回 null */
export function parseImageProxyUrl(raw: string | null): URL | null {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  if (isBlockedHostname(url.hostname)) return null;
  return url;
}

/** 参考图片来源生成 Referer：豆瓣图片需要豆瓣 Referer，其余使用自身源站 */
export function buildImageReferer(url: URL): string {
  const host = url.hostname.toLowerCase();
  if (host.endsWith('doubanio.com') || host.endsWith('douban.com')) {
    return 'https://movie.douban.com/';
  }
  return `${url.protocol}//${url.host}/`;
}
