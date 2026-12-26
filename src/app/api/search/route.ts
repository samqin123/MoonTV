import { NextRequest, NextResponse } from 'next/server';

import { ApiSite, getConfig } from '@/lib/config';
import { searchFromApi } from '@/lib/downstream';
import type { SearchEvent } from '@/lib/search-stream';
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
    const mode = searchParams.get('stream');
    const stream =
      mode === '1' ||
      (mode === 'auto' && config.SiteConfig.FluidSearch !== false);
    const searchSite = async (site: ApiSite, signal: AbortSignal) => {
      let failed = false;
      const results = await searchFromApi(
        site,
        query,
        () => {
          failed = true;
        },
        { signal, maxPages: config.SiteConfig.SearchDownstreamMaxPage }
      ).catch(() => {
        failed = true;
        return [];
      });
      return {
        failed,
        results: config.SiteConfig.DisableYellowFilter
          ? results
          : results.filter(
              (result) =>
                !yellowWords.some((word) => result.type_name?.includes(word))
            ),
      };
    };

    if (stream) {
      const encoder = new TextEncoder();
      const pending = new AbortController();
      let cancelled = false;
      const abort = () => pending.abort();
      const body = new ReadableStream<Uint8Array>({
        async start(controller) {
          const send = (event: SearchEvent) => {
            if (!pending.signal.aborted)
              controller.enqueue(
                encoder.encode('data: ' + JSON.stringify(event) + '\n\n')
              );
          };
          if (request.signal.aborted) abort();
          request.signal.addEventListener('abort', abort, { once: true });
          try {
            send({ type: 'start', total: apiSites.length });
            await Promise.all(
              apiSites.map(async (site, index) => {
                const batch = await searchSite(site, pending.signal);
                send({ type: 'source', index, ...batch });
              })
            );
            send({ type: 'complete' });
          } finally {
            request.signal.removeEventListener('abort', abort);
            if (!cancelled) controller.close();
          }
        },
        cancel() {
          cancelled = true;
          abort();
        },
      });
      return new Response(body, {
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'private, no-store, no-transform',
          'X-Accel-Buffering': 'no',
        },
      });
    }

    const batches = await Promise.all(
      apiSites.map((site) => searchSite(site, request.signal))
    );
    const failedSources = batches.filter((batch) => batch.failed).length;
    if (apiSites.length > 0 && failedSources === apiSites.length) {
      return NextResponse.json(
        { error: '所有资源源请求失败', results: [], failedSources },
        { status: 502, headers: sourceHeaders }
      );
    }
    const flattenedResults = batches.flatMap((batch) => batch.results);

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
