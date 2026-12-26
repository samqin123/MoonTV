import { getSafeRedirect } from '../redirect';

describe('getSafeRedirect', () => {
  it('允许站内路径', () => {
    expect(getSafeRedirect('/')).toBe('/');
    expect(getSafeRedirect('/search?q=abc')).toBe('/search?q=abc');
  });

  it('拒绝外站与协议相对地址', () => {
    expect(getSafeRedirect('https://evil.com')).toBe('/');
    expect(getSafeRedirect('//evil.com')).toBe('/');
    expect(getSafeRedirect('/\\evil.com')).toBe('/');
    expect(getSafeRedirect('javascript:alert(1)')).toBe('/');
    expect(getSafeRedirect(null)).toBe('/');
    expect(getSafeRedirect('')).toBe('/');
  });
});
