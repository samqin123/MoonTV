import { NextRequest, NextResponse } from 'next/server';

import { getConfig } from '@/lib/config';
import { searchFromApi } from '@/lib/downstream';
import { requestSources, sourceHeaders } from '@/lib/source-access';
import { yellowWords } from '@/lib/yellow';

export const runtime = 'edge';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get('q');

  if (!query) {
    return NextResponse.json(
      { results: [] },
      {
        headers: sourceHeaders,
      }
    );
  }

  try {
    const config = await getConfig();
    const apiSites = requestSources(config, request);
    let failedSources = 0;
    const searchPromises = apiSites.map((site) =>
      searchFromApi(site, query, () => {
        failedSources += 1;
      })
    );
    const results = await Promise.all(searchPromises);
    if (apiSites.length > 0 && failedSources === apiSites.length) {
      return NextResponse.json(
        { error: '所有资源源请求失败', results: [], failedSources },
        { status: 502, headers: sourceHeaders }
      );
    }
    let flattenedResults = results.flat();
    if (!config.SiteConfig.DisableYellowFilter) {
      flattenedResults = flattenedResults.filter((result) => {
        const typeName = result.type_name || '';
        return !yellowWords.some((word: string) => typeName.includes(word));
      });
    }

    return NextResponse.json(
      { results: flattenedResults, failedSources },
      {
        headers: sourceHeaders,
      }
    );
  } catch (error) {
    return NextResponse.json(
      { error: '搜索失败' },
      { status: 500, headers: sourceHeaders }
    );
  }
}
