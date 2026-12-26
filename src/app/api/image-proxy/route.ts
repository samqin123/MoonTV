import { NextResponse } from 'next/server';

import { buildImageReferer, parseImageProxyUrl } from '@/lib/imageProxy';

export const runtime = 'edge';

const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8MB
const FETCH_TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 3;

interface ImageFetchResult {
  contentType: string;
  buffer: ArrayBuffer;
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
        Referer: buildImageReferer(url),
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
      const nextUrl = parseImageProxyUrl(new URL(location, url).toString());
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
  const imageUrl = parseImageProxyUrl(searchParams.get('url'));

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
