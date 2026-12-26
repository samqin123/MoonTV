import { NextResponse } from 'next/server';

import { parseCalendar } from '@/lib/anime-calendar';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

export async function GET() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch('https://api.bgm.tv/calendar', {
      headers: {
        Accept: 'application/json',
        'User-Agent':
          'Temporarys1/MoonTV/1.0 (https://github.com/Temporarys1/MoonTV)',
      },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error('Bangumi 暂不可用');
    const calendar = parseCalendar(await response.json());
    return NextResponse.json(calendar, {
      headers: { 'Cache-Control': 'public, max-age=1800, s-maxage=3600' },
    });
  } catch {
    return NextResponse.json(
      { error: '暂时无法获取番剧日历' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  } finally {
    clearTimeout(timer);
  }
}
