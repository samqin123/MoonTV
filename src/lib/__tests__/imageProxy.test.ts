/**
 * @jest-environment node
 */
import {
  buildImageReferer,
  isBlockedHostname,
  isPrivateIPv4,
  parseImageProxyUrl,
} from '../imageProxy';

describe('imageProxy URL 安全校验', () => {
  it('放行正常公网图片 URL', () => {
    const url = parseImageProxyUrl(
      'https://img1.doubanio.com/view/photo/s_ratio_poster/public/p1.jpg'
    );
    expect(url?.hostname).toBe('img1.doubanio.com');
    expect(parseImageProxyUrl('http://example.com/a.png')?.protocol).toBe(
      'http:'
    );
  });

  it('拒绝非法协议与带凭据的 URL', () => {
    expect(parseImageProxyUrl(null)).toBeNull();
    expect(parseImageProxyUrl('')).toBeNull();
    expect(parseImageProxyUrl('not a url')).toBeNull();
    expect(parseImageProxyUrl('file:///etc/passwd')).toBeNull();
    expect(parseImageProxyUrl('javascript:alert(1)')).toBeNull();
    expect(parseImageProxyUrl('ftp://example.com/a.jpg')).toBeNull();
    expect(
      parseImageProxyUrl('https://user:pass@example.com/a.jpg')
    ).toBeNull();
  });

  it('拦截本机、内网、链路本地与元数据地址', () => {
    const blocked = [
      'http://localhost/x',
      'http://foo.localhost/x',
      'http://printer.local/x',
      'http://service.internal/x',
      'http://metadata.google.internal/x',
      'http://127.0.0.1/x',
      'http://10.0.0.1/x',
      'http://172.16.0.1/x',
      'http://172.31.255.255/x',
      'http://192.168.1.1/x',
      'http://169.254.169.254/latest/meta-data/',
      'http://100.64.0.1/x',
      'http://0.0.0.0/x',
      'http://[::1]/x',
      'http://[fc00::1]/x',
      'http://[fe80::1]/x',
    ];
    for (const raw of blocked) {
      expect(parseImageProxyUrl(raw)).toBeNull();
    }
  });

  it('不误伤公网地址', () => {
    expect(parseImageProxyUrl('http://8.8.8.8/x.jpg')).not.toBeNull();
    expect(parseImageProxyUrl('https://172.32.0.1/x.jpg')).not.toBeNull();
    expect(parseImageProxyUrl('https://192.169.0.1/x.jpg')).not.toBeNull();
    expect(isBlockedHostname('img.example.com')).toBe(false);
    expect(isPrivateIPv4('999.1.1.1')).toBe(true);
  });

  it('豆瓣图片使用豆瓣 Referer，其余使用自身源站', () => {
    expect(buildImageReferer(new URL('https://img1.doubanio.com/a.jpg'))).toBe(
      'https://movie.douban.com/'
    );
    expect(buildImageReferer(new URL('https://movie.douban.com/a.jpg'))).toBe(
      'https://movie.douban.com/'
    );
    expect(
      buildImageReferer(new URL('https://img.example.com:8443/a.jpg'))
    ).toBe('https://img.example.com:8443/');
  });
});
