/**
 * @jest-environment node
 */
import { webcrypto } from 'crypto';

import {
  createSessionPayload,
  hmacHex,
  isSessionFresh,
  SESSION_MAX_AGE_MS,
  timingSafeEqual,
  verifyHmacHex,
  verifySessionPayload,
} from '../session';

beforeAll(() => {
  // Jest 27 的 node 环境不会自动暴露 Web Crypto，这里补齐
  if (!globalThis.crypto?.subtle) {
    Object.defineProperty(globalThis, 'crypto', {
      value: webcrypto,
      configurable: true,
    });
  }
});

describe('session 签名', () => {
  const secret = 'test-secret';

  it('HMAC 签名可复现且可校验', async () => {
    const sig = await hmacHex('alice:123', secret);
    expect(sig).toMatch(/^[0-9a-f]{64}$/);
    expect(await hmacHex('alice:123', secret)).toBe(sig);
    expect(await verifyHmacHex('alice:123', sig, secret)).toBe(true);
    expect(await verifyHmacHex('alice:124', sig, secret)).toBe(false);
    expect(await verifyHmacHex('alice:123', sig, 'other-secret')).toBe(false);
  });

  it('拒绝非法签名格式', async () => {
    expect(await verifyHmacHex('data', 'not-hex', secret)).toBe(false);
    expect(await verifyHmacHex('data', '', secret)).toBe(false);
  });

  it('生成并校验带过期时间的会话', async () => {
    const payload = await createSessionPayload({
      username: 'alice',
      role: 'admin',
      secret,
    });
    expect(payload.username).toBe('alice');
    expect(payload.role).toBe('admin');
    expect(payload.exp).toBeGreaterThan(Date.now());
    expect(await verifySessionPayload(payload, secret)).toBe(true);
  });

  it('localstorage 模式会话（无用户名）可用', async () => {
    const payload = await createSessionPayload({ role: 'user', secret });
    expect(payload.username).toBeUndefined();
    expect(await verifySessionPayload(payload, secret)).toBe(true);
  });

  it('过期会话被拒绝', async () => {
    const payload = await createSessionPayload({
      username: 'alice',
      secret,
      maxAgeMs: -1,
    });
    expect(await verifySessionPayload(payload, secret)).toBe(false);
  });

  it('篡改用户名或签名被拒绝', async () => {
    const payload = await createSessionPayload({
      username: 'alice',
      secret,
    });
    const tampered = { ...payload, username: 'bob' };
    expect(await verifySessionPayload(tampered, secret)).toBe(false);
    expect(
      await verifySessionPayload(
        { ...payload, signature: '0'.repeat(64) },
        secret
      )
    ).toBe(false);
    expect(await verifySessionPayload(payload, 'wrong')).toBe(false);
    expect(await verifySessionPayload(null, secret)).toBe(false);
  });

  it('默认有效期为 7 天', async () => {
    const now = Date.now();
    const payload = await createSessionPayload({ secret, now });
    expect((payload.exp as number) - now).toBe(SESSION_MAX_AGE_MS);
  });

  it('isSessionFresh / timingSafeEqual', () => {
    expect(isSessionFresh(Date.now() + 1000)).toBe(true);
    expect(isSessionFresh(Date.now() - 1000)).toBe(false);
    expect(isSessionFresh(undefined)).toBe(false);
    expect(timingSafeEqual('abc', 'abc')).toBe(true);
    expect(timingSafeEqual('abc', 'abd')).toBe(false);
    expect(timingSafeEqual('abc', 'ab')).toBe(false);
  });
});
