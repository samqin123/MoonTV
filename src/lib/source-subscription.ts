import type { AdminConfig } from './admin.types';

type Sources = AdminConfig['SourceConfig'];

function checkedUrl(value: unknown, feed = false): string {
  const error = new Error(
    feed ? '请填写公开的 HTTPS 订阅地址' : '订阅中含有无效的视频源地址'
  );
  if (typeof value !== 'string' || value.length > 2048) throw error;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw error;
  }
  // 仅接受域名，拒绝本机地址、IP 字面量和带凭据的链接。
  if (
    (url.protocol !== 'https:' && (feed || url.protocol !== 'http:')) ||
    url.username ||
    url.password ||
    url.hash ||
    !/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(url.hostname) ||
    /\.(localhost|local|internal|lan)$/i.test(url.hostname)
  )
    throw error;
  return url.href;
}

export function subscriptionUrl(value: unknown) {
  const url = new URL(checkedUrl(value, true));
  if (url.hostname === 'github.com') {
    const parts = url.pathname.split('/');
    if (parts[3] !== 'blob' || parts.length < 6) {
      throw new Error('请打开仓库中的 JSON 或 TXT 文件，复制文件链接');
    }
    url.hostname = 'raw.githubusercontent.com';
    parts.splice(3, 1);
    url.pathname = parts.join('/');
  }
  return url.href;
}

function apiKey(api: string) {
  return api.trim().replace(/\/+$/, '');
}

// 预览和服务端保存共用同一套校验和合并规则，只读取 api_site。
export function mergeSubscription(current: Sources, sites: unknown) {
  if (!sites || typeof sites !== 'object' || Array.isArray(sites)) {
    throw new Error('订阅缺少 api_site 视频源列表');
  }
  const entries = Object.entries(sites);
  if (!entries.length || entries.length > 200) {
    throw new Error('订阅应包含 1 至 200 个视频源');
  }

  const local = current.filter((s) => s.from !== 'subscription');
  const keys = new Set(local.map((s) => s.key));
  const apis = new Set(local.map((s) => apiKey(s.api)));
  const incoming = new Map<string, Sources[number]>();
  for (const [key, site] of entries) {
    if (
      !/^[a-z0-9_.-]{1,128}$/i.test(key) ||
      key in Object.prototype ||
      typeof site?.name !== 'string' ||
      !site.name.trim() ||
      site.name.length > 128
    ) {
      throw new Error('订阅中含有无效的源标识或名称');
    }
    const api = checkedUrl(site.api);
    const detail = site.detail
      ? checkedUrl(site.detail).replace(/\/+$/, '')
      : undefined;
    if (keys.has(key) || apis.has(apiKey(api))) continue;
    apis.add(apiKey(api));
    incoming.set(key, {
      key,
      name: site.name.trim(),
      api,
      detail,
      from: 'subscription',
      disabled: false,
    });
  }

  const skipped = entries.length - incoming.size;
  const sources: Sources = [];
  const removed: Sources = [];
  const changed: Sources = [];
  for (const source of current) {
    if (source.from !== 'subscription') {
      sources.push(source);
      continue;
    }
    const next = incoming.get(source.key);
    if (!next) {
      removed.push(source);
      continue;
    }
    incoming.delete(source.key);
    next.disabled = source.disabled;
    sources.push(next);
    if (
      source.api !== next.api ||
      source.detail !== next.detail ||
      source.name !== next.name
    ) {
      changed.push(next);
    }
  }
  const added = Array.from(incoming.values());
  return { sources: sources.concat(added), added, changed, removed, skipped };
}
