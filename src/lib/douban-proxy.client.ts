import { useSyncExternalStore } from 'react';

import {
  cdnUrl,
  defaults,
  imagePrefix,
  legacySettings,
  ProxySettings,
  resolveSettings,
  validSettings,
} from './douban-proxy';

const key = 'moontv.doubanRoutes';
type Runtime = {
  STORAGE_TYPE?: string;
  DOUBAN_PROXY?: string;
  IMAGE_PROXY?: string;
};
function runtime() {
  return (window as Window & { RUNTIME_CONFIG?: Runtime }).RUNTIME_CONFIG ?? {};
}
function initialSite() {
  if (typeof window === 'undefined') return legacySettings();
  const config = runtime();
  return legacySettings(config.DOUBAN_PROXY, config.IMAGE_PROXY);
}

export function readLocalRoutes(): ProxySettings {
  if (typeof window === 'undefined') return defaults;
  try {
    const saved = localStorage.getItem(key);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (validSettings(parsed)) return parsed;
    }
    const data = localStorage.getItem('enableDoubanProxy');
    const image = localStorage.getItem('enableImageProxy');
    const dataUrl = localStorage.getItem('doubanProxyUrl');
    const imageUrl = localStorage.getItem('imageProxyUrl');
    const legacy = legacySettings(
      dataUrl ?? runtime().DOUBAN_PROXY,
      imageUrl ?? runtime().IMAGE_PROXY
    );
    return {
      ...legacy,
      data:
        data === 'false'
          ? 'server'
          : dataUrl === null
          ? 'inherit'
          : legacy.data,
      image:
        image === 'false'
          ? 'direct'
          : imageUrl === null
          ? 'inherit'
          : legacy.image,
    };
  } catch {
    return defaults;
  }
}

let site = initialSite();
let current = resolveSettings(site, readLocalRoutes());
let loading: Promise<void> | undefined;
const listeners = new Set<() => void>();
function notify() {
  current = resolveSettings(site, readLocalRoutes());
  listeners.forEach((listener) => listener());
}

export function saveLocalRoutes(value: ProxySettings) {
  localStorage.setItem(key, JSON.stringify(value));
  notify();
}

export function loadSiteRoutes() {
  if (!runtime().STORAGE_TYPE || runtime().STORAGE_TYPE === 'localstorage')
    return Promise.resolve();
  if (!loading) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    loading = fetch('/api/douban/proxy-config', {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const settings = await response.json();
        if (!validSettings(settings)) throw new Error();
        site = settings;
        notify();
      })
      .catch(() => {
        loading = undefined;
      })
      .finally(() => clearTimeout(timer));
  }
  return loading;
}

export function invalidateSiteRoutes() {
  loading = undefined;
  return loadSiteRoutes();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  void loadSiteRoutes();
  return () => {
    listeners.delete(listener);
  };
}
export function useSiteRoutes() {
  return useSyncExternalStore(
    subscribe,
    () => site,
    () => defaults
  );
}
export async function dataProxyUrl(original: string) {
  await loadSiteRoutes();
  if (current.data === 'custom' && current.dataUrl)
    return current.dataUrl + encodeURIComponent(original);
  return cdnUrl(original, current.data, 'data');
}

export function imageRoute(original: string, settings: ProxySettings) {
  if (!original || original.startsWith('/') || !/^https?:\/\//i.test(original))
    return original;
  const { image, imageUrl } = settings;
  if (image === 'custom' && imageUrl)
    return imageUrl + encodeURIComponent(original);
  if (image === 'server') return imagePrefix + encodeURIComponent(original);
  return cdnUrl(original, image, 'image') ?? original;
}

export function useImageRoute(original: string) {
  const settings = useSyncExternalStore(
    subscribe,
    () => current,
    () => defaults
  );
  const src = imageRoute(original, settings);
  const retry =
    (settings.image === 'ali' || settings.image === 'tencent') &&
    src !== original
      ? imagePrefix + encodeURIComponent(original)
      : '';
  return { src, retry };
}
