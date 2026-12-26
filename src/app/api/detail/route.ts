import { NextRequest, NextResponse } from 'next/server';

import { getConfig } from '@/lib/config';
import { getDetailFromApi } from '@/lib/downstream';
import { requestSources, sourceHeaders } from '@/lib/source-access';

export const runtime = 'edge';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  const sourceCode = searchParams.get('source');

  if (!id || !sourceCode) {
    return NextResponse.json(
      { error: '缺少必要参数' },
      { status: 400, headers: sourceHeaders }
    );
  }

  if (!/^[\w-]+$/.test(id)) {
    return NextResponse.json(
      { error: '无效的视频ID格式' },
      { status: 400, headers: sourceHeaders }
    );
  }

  try {
    const apiSites = requestSources(await getConfig(), request);
    const apiSite = apiSites.find((site) => site.key === sourceCode);

    if (!apiSite) {
      return NextResponse.json(
        { error: '无效的API来源' },
        { status: 400, headers: sourceHeaders }
      );
    }

    const result = await getDetailFromApi(apiSite, id);

    return NextResponse.json(result, {
      headers: sourceHeaders,
    });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500, headers: sourceHeaders }
    );
  }
}
