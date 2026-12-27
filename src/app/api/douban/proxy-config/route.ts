import { NextResponse } from 'next/server';

import { getConfig } from '@/lib/config';
import { defaults, legacySettings, resolveSettings } from '@/lib/douban-proxy';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

export async function GET() {
  const { SiteConfig: site } = await getConfig();
  const routes = resolveSettings(
    legacySettings(site.DoubanProxy, site.ImageProxy),
    site.DoubanRoutes ?? defaults
  );
  return NextResponse.json(
    {
      ...routes,
      dataUrl: routes.data === 'custom' ? routes.dataUrl : '',
      imageUrl: routes.image === 'custom' ? routes.imageUrl : '',
    },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}
