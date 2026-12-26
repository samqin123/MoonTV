import {
  DEFAULT_IMAGE_PROXY_PREFIX,
  getImageProxyUrl,
  toProxyImageUrl,
  upgradeImageUrlToHttps,
} from '../utils';

describe('图片代理工具', () => {
  beforeEach(() => {
    localStorage.clear();
    delete (window as unknown as { RUNTIME_CONFIG?: unknown }).RUNTIME_CONFIG;
  });

  it('默认不强制走代理', () => {
    expect(getImageProxyUrl()).toBeNull();
  });

  it('失败降级地址使用内置同源代理', () => {
    expect(toProxyImageUrl('https://img.example.com/a.jpg')).toBe(
      `${DEFAULT_IMAGE_PROXY_PREFIX}${encodeURIComponent(
        'https://img.example.com/a.jpg'
      )}`
    );
  });

  it('用户显式配置代理时优先使用用户配置', () => {
    localStorage.setItem('enableImageProxy', 'true');
    localStorage.setItem('imageProxyUrl', 'https://proxy.example.com/?url=');
    expect(getImageProxyUrl()).toBe('https://proxy.example.com/?url=');
    expect(toProxyImageUrl('https://img.example.com/a.jpg')).toBe(
      `https://proxy.example.com/?url=${encodeURIComponent(
        'https://img.example.com/a.jpg'
      )}`
    );
  });

  it('站点运行时配置仅作为降级代理，不强制走代理', () => {
    (
      window as unknown as { RUNTIME_CONFIG?: { IMAGE_PROXY: string } }
    ).RUNTIME_CONFIG = { IMAGE_PROXY: '/custom-proxy?url=' };
    expect(getImageProxyUrl()).toBeNull();
    expect(toProxyImageUrl('https://a.com/x.jpg')).toBe(
      `/custom-proxy?url=${encodeURIComponent('https://a.com/x.jpg')}`
    );
  });

  it('仅 HTTPS 页面下升级 http 图片', () => {
    // jsdom 默认 http://localhost，不应升级
    expect(upgradeImageUrlToHttps('http://a.com/x.jpg')).toBe(
      'http://a.com/x.jpg'
    );
    expect(upgradeImageUrlToHttps('https://a.com/x.jpg')).toBe(
      'https://a.com/x.jpg'
    );
    expect(upgradeImageUrlToHttps('')).toBe('');
  });
});
