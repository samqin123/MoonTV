import { subscriptionUrl } from './source-subscription';

export async function decodeSubscription(raw: string): Promise<unknown> {
  const text = raw.trim();
  if (!text.startsWith('{') && text.length > 24 * 1024) {
    throw new Error('Base58 订阅超过 24 KB，请改用 JSON 文件');
  }
  try {
    const json = text.startsWith('{')
      ? text
      : new TextDecoder('utf-8', { fatal: true }).decode(
          (await import('bs58')).default.decode(text)
        );
    return JSON.parse(json).api_site;
  } catch {
    throw new Error('无法解析订阅，请检查是否为 JSON 或 Base58 TXT 文件');
  }
}

// 浏览器直接读取公开订阅。确认时只提交预览过的列表，不在服务端重新下载。
export async function readSubscription(input: string) {
  const url = subscriptionUrl(input);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, {
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      signal: controller.signal,
    });
    if (!response.ok || !response.body) {
      throw new Error('订阅读取失败，HTTP ' + response.status);
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let size = 0;
    let text = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 256 * 1024) {
        await reader.cancel();
        throw new Error('订阅文件超过 256 KB');
      }
      text += decoder.decode(value, { stream: true });
    }
    return { url, sites: await decodeSubscription(text + decoder.decode()) };
  } catch (error) {
    if (controller.signal.aborted) throw new Error('读取订阅超时，请稍后重试');
    if (error instanceof TypeError) {
      throw new Error(
        '无法读取订阅，请检查网络和链接，确认订阅站点允许跨域访问'
      );
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
