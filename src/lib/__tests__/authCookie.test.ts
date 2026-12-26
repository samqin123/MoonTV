/**
 * @jest-environment node
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { webcrypto } from 'crypto';

import { applyAuthCookies, clearAuthCookies, parseJsonCookie } from '../auth';
import { createSessionPayload } from '../session';

beforeAll(() => {
  if (!globalThis.crypto?.subtle) {
    Object.defineProperty(globalThis, 'crypto', {
      value: webcrypto,
      configurable: true,
    });
  }
});

interface StoredCookie {
  name: string;
  value: string;
  options: Record<string, any>;
}

const fakeRequest = (proto: 'http:' | 'https:') =>
  ({
    nextUrl: { protocol: proto },
    headers: {
      get: (key: string) =>
        key === 'x-forwarded-proto' ? proto.replace(':', '') : null,
    },
  } as any);

const fakeResponse = () => {
  const store: StoredCookie[] = [];
  const res = {
    cookies: {
      set: (name: string, value: string, options: Record<string, any>) => {
        store.push({ name, value, options });
      },
    },
  } as any;
  return { res, store };
};

describe('auth cookies', () => {
  const secret = 'cookie-secret';

  it('写入 httpOnly auth 与可读 auth_meta，https 下带 Secure', async () => {
    const { res, store } = fakeResponse();
    const payload = await createSessionPayload({
      username: 'alice',
      role: 'admin',
      secret,
      ver: 2,
    });
    applyAuthCookies(res, fakeRequest('https:'), payload);

    const auth = store.find((c) => c.name === 'auth');
    const meta = store.find((c) => c.name === 'auth_meta');
    if (!auth || !meta) throw new Error('缺少认证 Cookie');

    expect(auth.options.httpOnly).toBe(true);
    expect(auth.options.secure).toBe(true);
    expect(auth.options.sameSite).toBe('lax');
    expect(meta.options.httpOnly).toBe(false);
    expect(meta.options.secure).toBe(true);

    // 值只编码一次，解析后与 payload 一致，且不含明文密码
    const parsedAuth = parseJsonCookie(auth.value);
    expect(parsedAuth).toMatchObject({
      username: 'alice',
      role: 'admin',
      ver: 2,
    });
    expect(parsedAuth).not.toHaveProperty('password');

    const parsedMeta = parseJsonCookie(meta.value);
    expect(parsedMeta).toEqual({ username: 'alice', role: 'admin' });
  });

  it('http 请求不设置 Secure（兼容本地开发）', async () => {
    const { res, store } = fakeResponse();
    const payload = await createSessionPayload({ role: 'user', secret });
    applyAuthCookies(res, fakeRequest('http:'), payload);

    const auth = store.find((c) => c.name === 'auth');
    if (!auth) throw new Error('缺少认证 Cookie');
    expect(auth.options.secure).toBe(false);
  });

  it('清除 Cookie 时过期时间归零', () => {
    const { res, store } = fakeResponse();
    clearAuthCookies(res, fakeRequest('https:'));

    expect(store).toHaveLength(2);
    for (const c of store) {
      expect(c.value).toBe('');
      expect((c.options.expires as Date).getTime()).toBe(0);
    }
  });
});
