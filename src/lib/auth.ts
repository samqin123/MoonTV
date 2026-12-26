import { NextRequest, NextResponse } from 'next/server';

import { AUTH_COOKIE_NAME, AUTH_META_COOKIE_NAME } from '@/lib/constants';
import {
  SESSION_MAX_AGE_MS,
  SessionPayload,
  timingSafeEqual,
  verifyHmacHex,
  verifySessionPayload,
} from '@/lib/session';

export interface AuthInfo extends SessionPayload {
  /** 旧版 Cookie 中可能包含的明文密码字段（仅用于兼容旧会话） */
  password?: string;
}

/**
 * 解析 Cookie 中的 JSON：兼容明文 JSON、单次编码、双重编码（历史版本/框架自动编码）
 */
export function parseJsonCookie(raw: string): Record<string, unknown> | null {
  const candidates: string[] = [raw];
  let current = raw;
  for (let i = 0; i < 2; i++) {
    try {
      const decoded = decodeURIComponent(current);
      if (decoded === current) break;
      candidates.push(decoded);
      current = decoded;
    } catch {
      break;
    }
  }
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // 尝试下一个候选
    }
  }
  return null;
}

// 从cookie获取认证信息 (服务端使用)
export function getAuthInfoFromCookie(request: NextRequest): AuthInfo | null {
  const authCookie = request.cookies.get(AUTH_COOKIE_NAME);

  if (!authCookie) {
    return null;
  }

  return parseJsonCookie(authCookie.value) as AuthInfo | null;
}

// 从cookie获取认证信息 (客户端使用)
// 仅用于界面展示（用户名 / 角色），优先读取非 httpOnly 的 auth_meta；
// 兼容旧版可读 auth Cookie。
export function getAuthInfoFromBrowserCookie(): {
  password?: string;
  username?: string;
  signature?: string;
  timestamp?: number;
  role?: 'owner' | 'admin' | 'user';
} | null {
  if (typeof window === 'undefined') {
    return null;
  }

  try {
    // 解析 document.cookie
    const cookies = document.cookie.split(';').reduce((acc, cookie) => {
      const trimmed = cookie.trim();
      const firstEqualIndex = trimmed.indexOf('=');

      if (firstEqualIndex > 0) {
        const key = trimmed.substring(0, firstEqualIndex);
        const value = trimmed.substring(firstEqualIndex + 1);
        if (key && value) {
          acc[key] = value;
        }
      }

      return acc;
    }, {} as Record<string, string>);

    const metaCookie = cookies[AUTH_META_COOKIE_NAME];
    if (metaCookie) {
      return parseJsonCookie(metaCookie);
    }

    // 兼容旧版（auth 仍可被 JS 读取时的会话）
    const authCookie = cookies[AUTH_COOKIE_NAME];
    if (!authCookie) {
      return null;
    }

    return parseJsonCookie(authCookie) as {
      password?: string;
      username?: string;
      signature?: string;
      timestamp?: number;
      role?: 'owner' | 'admin' | 'user';
    } | null;
  } catch (error) {
    return null;
  }
}

function isHttpsRequest(request: NextRequest): boolean {
  return (
    request.nextUrl.protocol === 'https:' ||
    request.headers.get('x-forwarded-proto') === 'https'
  );
}

/**
 * 写入认证 Cookie：
 * - auth：包含签名与过期时间，httpOnly，JS 不可读
 * - auth_meta：仅含用户名与角色，供前端展示（非敏感）
 */
export function applyAuthCookies(
  response: NextResponse,
  request: NextRequest,
  payload: SessionPayload,
  maxAgeMs: number = SESSION_MAX_AGE_MS
): void {
  const expires = new Date(Date.now() + maxAgeMs);
  const secure = isHttpsRequest(request);

  // 直接传 JSON 字符串，由框架统一做一次 URI 编码，避免双重编码
  response.cookies.set(AUTH_COOKIE_NAME, JSON.stringify(payload), {
    path: '/',
    expires,
    sameSite: 'lax', // 支持 PWA / 站内跳转
    httpOnly: true,
    secure,
  });

  const meta = {
    username: payload.username || '',
    role: payload.role || 'user',
  };
  response.cookies.set(AUTH_META_COOKIE_NAME, JSON.stringify(meta), {
    path: '/',
    expires,
    sameSite: 'lax',
    httpOnly: false,
    secure,
  });
}

/** 清除认证 Cookie */
export function clearAuthCookies(
  response: NextResponse,
  request: NextRequest
): void {
  const secure = isHttpsRequest(request);
  for (const name of [AUTH_COOKIE_NAME, AUTH_META_COOKIE_NAME]) {
    response.cookies.set(name, '', {
      path: '/',
      expires: new Date(0),
      sameSite: 'lax',
      httpOnly: name === AUTH_COOKIE_NAME,
      secure,
    });
  }
}

/**
 * 服务端校验认证 Cookie 的签名与有效期（用于 API 的二次校验）
 * 兼容：新格式（含 ver）、旧版用户名签名 + timestamp、localstorage 旧版明文密码 Cookie。
 * 返回 null 表示未通过校验。
 */
export async function getVerifiedAuthInfo(
  request: NextRequest
): Promise<AuthInfo | null> {
  const authInfo = getAuthInfoFromCookie(request);
  if (!authInfo) return null;
  const secret = process.env.PASSWORD;
  if (!secret) return null;

  // 新格式：签名校验 + exp 过期校验
  if (await verifySessionPayload(authInfo, secret)) {
    return authInfo;
  }

  const storageType = process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage';

  // 旧版 localstorage：Cookie 中直接保存站点密码
  if (
    storageType === 'localstorage' &&
    authInfo.password &&
    timingSafeEqual(authInfo.password, secret)
  ) {
    return authInfo;
  }

  // 旧版数据库模式：仅对 username 签名 + timestamp 在有效期内
  if (
    storageType !== 'localstorage' &&
    authInfo.username &&
    authInfo.signature &&
    typeof authInfo.timestamp === 'number' &&
    Date.now() - authInfo.timestamp <= SESSION_MAX_AGE_MS &&
    (await verifyLegacySignature(authInfo.username, authInfo.signature, secret))
  ) {
    return authInfo;
  }

  return null;
}

// 兼容旧版签名的校验（旧格式仅签名 username），供中间件过渡使用
export async function verifyLegacySignature(
  username: string,
  signature: string,
  secret: string
): Promise<boolean> {
  return verifyHmacHex(username, signature, secret);
}
