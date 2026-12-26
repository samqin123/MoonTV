import { NextResponse } from 'next/server';

import { getAvailableApiSites, getCacheTime } from '@/lib/config';
import { withCache } from '@/lib/memoryCache';

export const runtime = 'edge';

// OrionTV 兼容接口
export async function GET() {
  try {
    const cacheTime = await getCacheTime();
    const apiSites = await withCache('search:resources', cacheTime, () =>
      getAvailableApiSites()
    );

    return NextResponse.json(apiSites, {
      headers: {
        'Cache-Control': `public, max-age=${cacheTime}, s-maxage=${cacheTime}`,
        'CDN-Cache-Control': `public, s-maxage=${cacheTime}`,
        'Vercel-CDN-Cache-Control': `public, s-maxage=${cacheTime}`,
      },
    });
  } catch (error) {
    return NextResponse.json({ error: '获取资源失败' }, { status: 500 });
  }
}
