import { NextResponse } from 'next/server';

import { getCacheTime, getConfig } from '@/lib/config';
import { searchFromApi } from '@/lib/downstream';
import { withCache } from '@/lib/memoryCache';
import { yellowWords } from '@/lib/yellow';

export const runtime = 'edge';

function cacheHeaders(cacheTime: number) {
  return {
    'Cache-Control': `public, max-age=${cacheTime}, s-maxage=${cacheTime}`,
    'CDN-Cache-Control': `public, s-maxage=${cacheTime}`,
    'Vercel-CDN-Cache-Control': `public, s-maxage=${cacheTime}`,
  };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get('q');
  const cacheTime = await getCacheTime();

  if (!query) {
    return NextResponse.json(
      { results: [] },
      { headers: cacheHeaders(cacheTime) }
    );
  }

  try {
    const results = await withCache(`search:${query}`, cacheTime, async () => {
      const config = await getConfig();
      const apiSites = config.SourceConfig.filter((site) => !site.disabled);
      const searchPromises = apiSites.map((site) => searchFromApi(site, query));

      const settled = await Promise.all(searchPromises);
      let flattenedResults = settled.flat();
      if (!config.SiteConfig.DisableYellowFilter) {
        flattenedResults = flattenedResults.filter((result) => {
          const typeName = result.type_name || '';
          return !yellowWords.some((word: string) => typeName.includes(word));
        });
      }
      return flattenedResults;
    });

    return NextResponse.json({ results }, { headers: cacheHeaders(cacheTime) });
  } catch (error) {
    return NextResponse.json({ error: '搜索失败' }, { status: 500 });
  }
}
