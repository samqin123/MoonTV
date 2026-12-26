/**
 * 轻量进程内 TTL 缓存（Edge / Node 通用，无外部依赖）
 * 用途：Cloudflare Pages 等边缘部署下，同一 isolate 内的重复上游请求合并；
 * 多 isolate 场景下仍有 CDN 缓存头兜底。
 */

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const MAX_ENTRIES = 300;
// 单条缓存最长 10 分钟，避免配置/片源更新后长时间不生效
const MAX_TTL_SECONDS = 600;

const store = new Map<string, CacheEntry<unknown>>();

function getRaw<T>(key: string): T | undefined {
  const entry = store.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    store.delete(key);
    return undefined;
  }
  return entry.value as T;
}

function setRaw<T>(key: string, value: T, ttlSeconds: number): void {
  const ttl = Math.max(1, Math.min(ttlSeconds || 60, MAX_TTL_SECONDS));
  // 超出容量时淘汰最早插入的条目（Map 保持插入顺序）
  if (store.size >= MAX_ENTRIES && !store.has(key)) {
    const firstKey = store.keys().next().value;
    if (firstKey !== undefined) store.delete(firstKey);
  }
  store.set(key, { value, expiresAt: Date.now() + ttl * 1000 });
}

/**
 * 读取缓存；未命中时执行 loader 并写入缓存
 */
export async function withCache<T>(
  key: string,
  ttlSeconds: number,
  loader: () => Promise<T>
): Promise<T> {
  const cached = getRaw<T>(key);
  if (cached !== undefined) return cached;

  const value = await loader();
  setRaw(key, value, ttlSeconds);
  return value;
}

/**
 * 清除全部缓存（管理端更新配置后调用）
 */
export function clearMemoryCache(): void {
  store.clear();
}
