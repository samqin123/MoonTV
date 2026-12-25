const MAX_ENTRIES = 200;
const cache = new Map<
  string,
  { promise: Promise<string | null>; expires: number }
>();

export function getFallbackPoster(
  title: string,
  type: 'movie' | 'tv',
  year?: string
): Promise<string | null> {
  const params = new URLSearchParams({ title, type });
  if (year && /^\d{4}$/.test(year)) params.set('year', year);
  const key = params.toString();
  const existing = cache.get(key);
  if (existing && existing.expires > Date.now()) return existing.promise;
  if (existing) cache.delete(key);
  if (cache.size >= MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  const entry = {
    promise: Promise.resolve<string | null>(null),
    expires: Date.now() + 30000,
  };
  entry.promise = fetch(`/api/tmdb-poster?${key}`, {
    signal: controller.signal,
  })
    .then(async (response) => {
      if (!response.ok) return null;
      const data: { poster?: string | null } = await response.json();
      if (data.poster) entry.expires = Date.now() + 3600000;
      return data.poster || null;
    })
    .catch(() => null)
    .finally(() => clearTimeout(timeout));
  cache.set(key, entry);
  return entry.promise;
}
