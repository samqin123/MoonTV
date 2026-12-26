/**
 * @jest-environment node
 */
import { parseJsonCookie } from '../auth';

describe('parseJsonCookie', () => {
  const payload = { role: 'user', exp: 123, signature: 'abc' };

  it('解析明文 JSON', () => {
    expect(parseJsonCookie(JSON.stringify(payload))).toEqual(payload);
  });

  it('解析单次 URI 编码', () => {
    expect(
      parseJsonCookie(encodeURIComponent(JSON.stringify(payload)))
    ).toEqual(payload);
  });

  it('兼容双重 URI 编码（历史版本）', () => {
    const doubleEncoded = encodeURIComponent(
      encodeURIComponent(JSON.stringify(payload))
    );
    expect(parseJsonCookie(doubleEncoded)).toEqual(payload);
  });

  it('非法内容返回 null', () => {
    expect(parseJsonCookie('not-json')).toBeNull();
    expect(parseJsonCookie('')).toBeNull();
    expect(parseJsonCookie('[1,2,3]')).toBeNull();
    expect(parseJsonCookie('%E0%A4%A')).toBeNull();
  });
});
