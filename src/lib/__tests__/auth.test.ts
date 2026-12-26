/**
 * @jest-environment node
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { webcrypto } from 'crypto';

import { getVerifiedAuthInfo } from '../auth';
import { createSessionPayload, hmacHex } from '../session';

beforeAll(() => {
  if (!globalThis.crypto?.subtle) {
    Object.defineProperty(globalThis, 'crypto', {
      value: webcrypto,
      configurable: true,
    });
  }
});

const fakeRequest = (cookieValue: string) =>
  ({ cookies: { get: () => ({ value: cookieValue }) } } as any);

describe('getVerifiedAuthInfo', () => {
  const secret = 'site-secret';

  beforeEach(() => {
    process.env.PASSWORD = secret;
    process.env.NEXT_PUBLIC_STORAGE_TYPE = 'localstorage';
  });

  afterAll(() => {
    delete process.env.PASSWORD;
    delete process.env.NEXT_PUBLIC_STORAGE_TYPE;
  });

  it('接受新格式签名 Cookie', async () => {
    const payload = await createSessionPayload({ role: 'user', secret });
    const value = encodeURIComponent(JSON.stringify(payload));
    const info = await getVerifiedAuthInfo(fakeRequest(value));
    expect(info?.role).toBe('user');
  });

  it('兼容旧版明文密码 Cookie（localstorage）', async () => {
    const legacy = encodeURIComponent(
      JSON.stringify({ role: 'user', password: secret })
    );
    const info = await getVerifiedAuthInfo(fakeRequest(legacy));
    expect(info?.password).toBe(secret);
  });

  it('拒绝错误密码与篡改内容', async () => {
    const bad = encodeURIComponent(
      JSON.stringify({ role: 'user', password: 'wrong' })
    );
    expect(await getVerifiedAuthInfo(fakeRequest(bad))).toBeNull();

    const payload = await createSessionPayload({
      username: 'alice',
      secret,
    });
    const tampered = encodeURIComponent(
      JSON.stringify({ ...payload, username: 'bob' })
    );
    expect(await getVerifiedAuthInfo(fakeRequest(tampered))).toBeNull();
  });

  it('数据库模式下接受旧版 username 签名 Cookie（timestamp 有效期内）', async () => {
    process.env.NEXT_PUBLIC_STORAGE_TYPE = 'd1';
    const username = 'alice';
    const signature = await hmacHex(username, secret);
    const legacy = encodeURIComponent(
      JSON.stringify({
        role: 'user',
        username,
        signature,
        timestamp: Date.now(),
      })
    );
    const info = await getVerifiedAuthInfo(fakeRequest(legacy));
    expect(info?.username).toBe('alice');

    // 过期的旧版签名被拒绝
    const expired = encodeURIComponent(
      JSON.stringify({
        role: 'user',
        username,
        signature,
        timestamp: Date.now() - 8 * 24 * 60 * 60 * 1000,
      })
    );
    expect(await getVerifiedAuthInfo(fakeRequest(expired))).toBeNull();
  });
});
