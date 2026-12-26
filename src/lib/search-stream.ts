import type { SearchResult } from './types';

export type SearchEvent =
  | { type: 'start'; total: number }
  | { type: 'source'; index: number; results: SearchResult[]; failed: boolean }
  | { type: 'complete' };

export interface SearchProgress {
  completed: number;
  total: number;
  failed: number;
}

// 本站的 SSE 每个事件只有一行 JSON。分块边界可能落在中文字符或事件中间。
export async function readSearchStream(
  stream: ReadableStream<Uint8Array>,
  signal: AbortSignal,
  update: (results: SearchResult[], progress: SearchProgress) => void
) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  const batches = new Map<number, SearchResult[]>();
  let total = 0;
  let failed = 0;
  let buffer = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    timer = undefined;
    if (signal.aborted) return;
    // 先到的源立即显示，最终仍按管理员设置的源顺序聚合。
    const results = Array.from(batches.keys())
      .sort((a, b) => a - b)
      .flatMap((index) => batches.get(index) ?? []);
    update(results, { completed: batches.size, total, failed });
  };
  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const event: SearchEvent = JSON.parse(line.slice(5));
        if (event.type === 'start') {
          total = event.total;
          flush();
        } else if (event.type === 'source') {
          if (batches.has(event.index)) continue;
          if (event.failed) failed++;
          batches.set(event.index, event.results);
          if (timer === undefined) timer = setTimeout(flush, 80);
        } else if (event.type === 'complete') {
          if (batches.size !== total) break;
          return { total, failed };
        }
      }
    }
    throw new Error('搜索连接中断');
  } finally {
    clearTimeout(timer);
    flush();
    await reader.cancel().catch(() => undefined);
  }
}
