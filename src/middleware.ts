import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie, verifyLegacySignature } from '@/lib/auth';
import {
  SESSION_MAX_AGE_MS,
  timingSafeEqual,
  verifySessionPayload,
} from '@/lib/session';

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 跳过不需要认证的路径
  if (shouldSkipAuth(pathname)) {
    return NextResponse.next();
  }

  const storageType = process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage';
  const secret = process.env.PASSWORD;

  if (!secret) {
    // 如果没有设置密码，重定向到警告页面
    const warningUrl = new URL('/warning', request.url);
    return NextResponse.redirect(warningUrl);
  }

  // 从cookie获取认证信息
  const authInfo = getAuthInfoFromCookie(request);

  if (!authInfo) {
    return handleAuthFailure(request, pathname);
  }

  // 新格式会话：签名覆盖 `${username}:${exp}`，并校验过期时间
  if (await verifySessionPayload(authInfo, secret)) {
    if (storageType !== 'localstorage' && !authInfo.username) {
      return handleAuthFailure(request, pathname);
    }
    return NextResponse.next();
  }

  // ---- 以下为旧版 Cookie 兼容（升级前签发的会话，随 7 天 Cookie 过期自然淘汰） ----

  // localstorage 模式旧版：Cookie 中直接保存站点密码
  if (
    storageType === 'localstorage' &&
    authInfo.password &&
    timingSafeEqual(authInfo.password, secret)
  ) {
    return NextResponse.next();
  }

  // 数据库模式旧版：仅对 username 签名 + timestamp 在有效期内
  if (
    storageType !== 'localstorage' &&
    authInfo.username &&
    authInfo.signature &&
    typeof authInfo.timestamp === 'number' &&
    Date.now() - authInfo.timestamp <= SESSION_MAX_AGE_MS &&
    (await verifyLegacySignature(authInfo.username, authInfo.signature, secret))
  ) {
    return NextResponse.next();
  }

  return handleAuthFailure(request, pathname);
}

// 处理认证失败的情况
function handleAuthFailure(
  request: NextRequest,
  pathname: string
): NextResponse {
  // 如果是 API 路由，返回 401 状态码
  if (pathname.startsWith('/api')) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  // 否则重定向到登录页面
  const loginUrl = new URL('/login', request.url);
  // 保留完整的URL，包括查询参数
  const fullUrl = `${pathname}${request.nextUrl.search}`;
  loginUrl.searchParams.set('redirect', fullUrl);
  return NextResponse.redirect(loginUrl);
}

// 判断是否需要跳过认证的路径
function shouldSkipAuth(pathname: string): boolean {
  const skipPaths = [
    '/_next',
    '/favicon.ico',
    '/robots.txt',
    '/manifest.json',
    '/sw.js',
    '/workbox-',
    '/icons/',
    '/logo.png',
    '/screenshot',
  ];

  return skipPaths.some((path) => pathname.startsWith(path));
}

// 配置middleware匹配规则
export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|robots.txt|manifest.json|sw.js|workbox-|icons/|logo.png|screenshot|login|warning|api/login|api/register|api/logout|api/cron|api/server-config).*)',
  ],
};
