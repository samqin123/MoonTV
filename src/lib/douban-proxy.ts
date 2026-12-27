export type RouteMode =
  | 'inherit'
  | 'server'
  | 'direct'
  | 'ali'
  | 'tencent'
  | 'custom';
export type RouteKind = 'data' | 'image';
export interface ProxySettings {
  data: Exclude<RouteMode, 'direct'>;
  image: RouteMode;
  dataUrl: string;
  imageUrl: string;
}

export const defaults: ProxySettings = {
  data: 'inherit',
  image: 'inherit',
  dataUrl: '',
  imageUrl: '',
};
export const imagePrefix = '/api/image-proxy?url=';
export const routeNames = {
  inherit: '跟随站点',
  server: '本站服务器代理',
  direct: '直连豆瓣',
  ali: '阿里云 CDN · CMLiussss',
  tencent: '腾讯云 CDN · CMLiussss',
  custom: '自定义代理',
};
export function validPrefix(value: string) {
  if (!value || /[\s\\#]/.test(value)) return false;
  if (/^\/(?!\/)/.test(value)) return true;
  try {
    const url = new URL(value);
    return (
      ['https:', 'http:'].includes(url.protocol) &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

export function validSettings(value: ProxySettings) {
  return (
    !!value &&
    (['data', 'image'] as const).every((kind) => {
      const url = kind === 'data' ? value.dataUrl : value.imageUrl;
      const mode: RouteMode = value[kind];
      return (
        typeof mode === 'string' &&
        Object.prototype.hasOwnProperty.call(routeNames, mode) &&
        !(kind === 'data' && mode === 'direct') &&
        typeof url === 'string' &&
        (mode !== 'custom' || validPrefix(url))
      );
    })
  );
}

export function legacySettings(dataUrl = '', imageUrl = ''): ProxySettings {
  return {
    data: dataUrl.trim() ? 'custom' : 'server',
    image:
      imageUrl.trim() === imagePrefix
        ? 'server'
        : imageUrl.trim()
        ? 'custom'
        : 'direct',
    dataUrl: dataUrl.trim(),
    imageUrl: imageUrl.trim(),
  };
}

export function resolveSettings(
  base: ProxySettings,
  overrides: ProxySettings
): ProxySettings {
  return {
    data: overrides.data === 'inherit' ? base.data : overrides.data,
    image: overrides.image === 'inherit' ? base.image : overrides.image,
    dataUrl: overrides.data === 'inherit' ? base.dataUrl : overrides.dataUrl,
    imageUrl:
      overrides.image === 'inherit' ? base.imageUrl : overrides.imageUrl,
  };
}

export function cdnUrl(original: string, mode: RouteMode, kind: RouteKind) {
  if (mode !== 'ali' && mode !== 'tencent') return null;
  try {
    const url = new URL(original);
    if (
      !['https:', 'http:'].includes(url.protocol) ||
      url.port ||
      url.username ||
      url.password
    )
      return null;
    const suffix = mode === 'ali' ? 'com' : 'net';
    if (kind === 'image') {
      if (!/^img\d*\.doubanio\.com$/.test(url.hostname)) return null;
      url.hostname = 'img.doubanio.cmliussss.' + suffix;
    } else {
      if (!['m.douban.com', 'movie.douban.com'].includes(url.hostname))
        return null;
      url.hostname = url.hostname.replace(/\.com$/, '.cmliussss.' + suffix);
    }
    url.protocol = 'https:';
    return url.href;
  } catch {
    return null;
  }
}
