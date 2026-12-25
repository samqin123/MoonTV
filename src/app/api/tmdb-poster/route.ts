import { NextResponse } from 'next/server';

export const runtime = 'edge';

interface TmdbResult {
  title?: string;
  original_title?: string;
  name?: string;
  original_name?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
}

function normalizeTitle(value: string) {
  return value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, '');
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const title = (searchParams.get('title') || '').trim();
  const type = searchParams.get('type');
  const year = searchParams.get('year');
  if (
    !title ||
    title.length > 160 ||
    (type !== 'movie' && type !== 'tv') ||
    (year !== null && !/^\d{4}$/.test(year))
  ) {
    return NextResponse.json({ poster: null }, { status: 400 });
  }

  const token = process.env.TMDB_READ_ACCESS_TOKEN;
  if (!token) return NextResponse.json({ poster: null }, { status: 503 });

  const query = new URLSearchParams({
    query: title,
    language: 'zh-CN',
    include_adult: 'false',
  });
  if (year) query.set(type === 'movie' ? 'year' : 'first_air_date_year', year);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(
      `https://api.themoviedb.org/3/search/${type}?${query}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
        signal: controller.signal,
      }
    );
    if (!response.ok)
      return NextResponse.json({ poster: null }, { status: 502 });
    const data: { results?: TmdbResult[] } = await response.json();
    const normalized = normalizeTitle(title);
    const match = (data.results || []).find(
      (item) =>
        !!normalized &&
        !!item.poster_path &&
        /^\/[A-Za-z0-9._-]+$/.test(item.poster_path) &&
        [item.title, item.original_title, item.name, item.original_name].some(
          (name) => !!name && normalizeTitle(name) === normalized
        ) &&
        (!year ||
          (item.release_date || item.first_air_date || '').slice(0, 4) === year)
    );
    const poster = match?.poster_path
      ? `https://image.tmdb.org/t/p/w500${match.poster_path}`
      : null;
    return NextResponse.json(
      { poster },
      {
        headers: {
          'Cache-Control': poster
            ? 'public, max-age=86400'
            : 'public, max-age=300',
        },
      }
    );
  } catch {
    return NextResponse.json({ poster: null }, { status: 502 });
  } finally {
    clearTimeout(timeout);
  }
}
