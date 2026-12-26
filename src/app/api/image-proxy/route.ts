import { NextResponse } from 'next/server';

export const runtime = 'edge';

const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8MB
const FETCH_TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 3;

// 内网/元数据/本机地址黑名单（Edge Runtime 无法做 DNS 解析，只能基于主机名与 IP 字面量校验）
const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'metadata',
  'metadata.google.internal',
  'instance-data',
  '169.254.169.254',
]);

function isPrivateIPv4(host: string): boolean {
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

function isBlockedHostname(hostname: string): boolean {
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
  // IPv6 本机/链路本地/唯一本地地址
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

/** 校验并返回合法的远程图片 URL，不合法返回 null */
function parseImageUrl(raw: string | null): URL | null {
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

interface ImageFetchResult {
  contentType: string;
  buffer: ArrayBuffer;
}

/** 参考图片来源生成 Referer：豆瓣图片需要豆瓣 Referer，其余使用自身源站 */
function buildReferer(url: URL): string {
  const host = url.hostname.toLowerCase();
  if (host.endsWith('doubanio.com') || host.endsWith('douban.com')) {
    return 'https://movie.douban.com/';
  }
  return `${url.protocol}//${url.host}/`;
}

/** 带超时、大小限制与重定向校验的图片抓取，防止 SSRF 与慢速响应拖垮边缘函数 */
async function fetchImage(url: URL, depth = 0): Promise<ImageFetchResult> {
  if (depth > MAX_REDIRECTS) {
    throw new Error('TOO_MANY_REDIRECTS');
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url.toString(), {
      signal: controller.signal,
      redirect: 'manual',
      headers: {
        Referer: buildReferer(url),
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
      },
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        throw new Error('INVALID_REDIRECT');
      }
      const nextUrl = parseImageUrl(new URL(location, url).toString());
      if (!nextUrl) {
        throw new Error('BLOCKED_REDIRECT');
      }
      return fetchImage(nextUrl, depth + 1);
    }

    if (!response.ok) {
      throw new Error(`UPSTREAM_${response.status}`);
    }

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.toLowerCase().startsWith('image/')) {
      throw new Error('NOT_AN_IMAGE');
    }

    const contentLength = Number(response.headers.get('content-length') || 0);
    if (contentLength > MAX_IMAGE_BYTES) {
      throw new Error('TOO_LARGE');
    }

    // 超时覆盖到响应体读取完成
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength === 0) {
      throw new Error('EMPTY_IMAGE');
    }
    if (buffer.byteLength > MAX_IMAGE_BYTES) {
      throw new Error('TOO_LARGE');
    }

    return { contentType, buffer };
  } finally {
    clearTimeout(timeoutId);
  }
}

function errorResponse(status: number, message: string): Response {
  return NextResponse.json(
    { error: message },
    { status, headers: { 'Cache-Control': 'no-store' } }
  );
}

// 图片代理：直连失败后的降级通道（同时兼容 OrionTV）
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const imageUrl = parseImageUrl(searchParams.get('url'));

  if (!imageUrl) {
    return errorResponse(400, 'Invalid image URL');
  }

  try {
    const { contentType, buffer } = await fetchImage(imageUrl);

    const headers = new Headers();
    headers.set('Content-Type', contentType);
    headers.set('Content-Length', String(buffer.byteLength));
    // 缓存半年，图片内容不可变
    headers.set(
      'Cache-Control',
      'public, max-age=15720000, s-maxage=15720000, immutable'
    );
    headers.set('CDN-Cache-Control', 'public, s-maxage=15720000');
    headers.set('Vercel-CDN-Cache-Control', 'public, s-maxage=15720000');

    return new Response(buffer, { status: 200, headers });
  } catch (error) {
    const message = (error as Error).message || '';
    if (
      message === 'BLOCKED_REDIRECT' ||
      message === 'TOO_MANY_REDIRECTS' ||
      message === 'INVALID_REDIRECT'
    ) {
      return errorResponse(400, 'Invalid redirect');
    }
    if (message === 'NOT_AN_IMAGE') {
      return errorResponse(415, 'Upstream is not an image');
    }
    if (message === 'TOO_LARGE') {
      return errorResponse(413, 'Image too large');
    }
    if (message === 'EMPTY_IMAGE') {
      return errorResponse(502, 'Empty image');
    }
    if (message.startsWith('UPSTREAM_')) {
      const status = Number(message.slice('UPSTREAM_'.length)) || 502;
      return errorResponse(status >= 400 ? status : 502, 'Upstream error');
    }
    const aborted = (error as Error).name === 'AbortError';
    return errorResponse(
      aborted ? 504 : 502,
      aborted ? 'Upstream timeout' : 'Error fetching image'
    );
  }
}
