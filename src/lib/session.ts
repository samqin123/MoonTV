/**
 * 会话签名工具（Edge / Node 通用，基于 Web Crypto，无外部依赖）
 *
 * 新格式 Cookie payload:
 *   { username?: string; role: 'owner' | 'admin' | 'user'; exp: number; timestamp: number; signature: string }
 * 签名内容: `${username || ''}:${exp}`，密钥为站点 PASSWORD。
 * - localstorage 模式 username 为空，签名内容为 `:${exp}`
 * - 数据库模式 username 为登录用户名
 */

export type UserRole = 'owner' | 'admin' | 'user';

export interface SessionPayload {
  username?: string;
  role?: UserRole;
  exp?: number;
  timestamp?: number;
  /** 会话版本：修改/重置密码时递增，用于让旧会话失效（缺省视为 0） */
  ver?: number;
  signature?: string;
}

/** 登录态有效期 7 天 */
export const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function getCrypto(): Crypto {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (!c || !c.subtle) {
    throw new Error('Web Crypto API is not available');
  }
  return c;
}

/** 计算 HMAC-SHA256 十六进制签名 */
export async function hmacHex(data: string, secret: string): Promise<string> {
  const crypto = getCrypto();
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(data));
  return Array.from(new Uint8Array(signature))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** 校验 HMAC-SHA256 十六进制签名 */
export async function verifyHmacHex(
  data: string,
  signature: string,
  secret: string
): Promise<boolean> {
  if (!signature || !secret || !/^[0-9a-f]+$/i.test(signature)) {
    return false;
  }
  try {
    const crypto = getCrypto();
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const hex = signature.match(/.{1,2}/g);
    if (!hex || hex.length * 2 !== signature.length) return false;
    const signatureBuffer = new Uint8Array(
      hex.map((byte) => parseInt(byte, 16))
    );
    return await crypto.subtle.verify(
      'HMAC',
      key,
      signatureBuffer,
      encoder.encode(data)
    );
  } catch {
    return false;
  }
}

/** 定长比较，避免时序侧信道 */
export function timingSafeEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * 生成签名原文
 * - 带 ver 的新格式：`${username}:${exp}:${ver}`
 * - 兼容旧格式（无 ver）：`${username}:${exp}`
 */
export function getSignData(
  username: string | undefined,
  exp: number,
  ver?: number
): string {
  return ver === undefined
    ? `${username || ''}:${exp}`
    : `${username || ''}:${exp}:${ver}`;
}

/** 会话版本是否与当前用户版本一致（缺省视为 0） */
export function isSessionVersionValid(
  payloadVer: number | undefined,
  currentVer: number | undefined
): boolean {
  return (payloadVer ?? 0) === (currentVer ?? 0);
}

/** 生成新的会话 payload（含签名、过期时间与会话版本） */
export async function createSessionPayload(options: {
  username?: string;
  role?: UserRole;
  secret: string;
  maxAgeMs?: number;
  now?: number;
  ver?: number;
}): Promise<SessionPayload> {
  const now = options.now ?? Date.now();
  const exp = now + (options.maxAgeMs ?? SESSION_MAX_AGE_MS);
  const ver = options.ver ?? 0;
  const payload: SessionPayload = {
    role: options.role || 'user',
    exp,
    timestamp: now,
    ver,
  };
  if (options.username) {
    payload.username = options.username;
  }
  payload.signature = await hmacHex(
    getSignData(options.username, exp, ver),
    options.secret
  );
  return payload;
}

/** 判断 exp 是否仍未过期 */
export function isSessionFresh(
  exp: number | undefined,
  now = Date.now()
): boolean {
  return typeof exp === 'number' && Number.isFinite(exp) && now < exp;
}

/** 校验新格式会话 payload：过期时间 + HMAC 签名（兼容无 ver 的旧 Cookie） */
export async function verifySessionPayload(
  payload: SessionPayload | null,
  secret: string | undefined
): Promise<boolean> {
  if (!payload || !secret) return false;
  if (!payload.signature || !isSessionFresh(payload.exp)) return false;
  return verifyHmacHex(
    getSignData(payload.username, payload.exp as number, payload.ver),
    payload.signature,
    secret
  );
}
