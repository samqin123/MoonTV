import { NextRequest, NextResponse } from 'next/server';

import { getConfig } from '@/lib/config';
import { requestSources, sourceHeaders } from '@/lib/source-access';

export const runtime = 'edge';

// OrionTV 兼容接口
export async function GET(request: NextRequest) {
  try {
    const apiSites = requestSources(await getConfig(), request);

    return NextResponse.json(apiSites, {
      headers: sourceHeaders,
    });
  } catch (error) {
    return NextResponse.json(
      { error: '获取资源失败' },
      { status: 500, headers: sourceHeaders }
    );
  }
}
