/** @jest-environment node */
import { mergeSubscription, subscriptionUrl } from './source-subscription';
import { decodeSubscription } from './source-subscription.client';

const site = { name: '测试', api: 'https://demo.example/api' };

describe('视频源订阅', () => {
  it('读取相同的 JSON 和 Base58 TXT，忽略其他站点配置', async () => {
    const sites = { abc: site };
    const txt =
      'QtDUhbTHrcijVGtMgd1YjiX97jKetrwhzRCHzAuiAADWvrtPREUYv1n1GyY6JAQxtqwgHzTmAw5ArFitJfKGRbGv5mdQnHHoa';
    expect(await decodeSubscription(txt + '\n')).toEqual(sites);
    expect(
      await decodeSubscription(
        JSON.stringify({ api_site: sites, cache_time: 1 })
      )
    ).toEqual(sites);
    await expect(decodeSubscription('<html>')).rejects.toThrow();
  });

  it('接受 GitHub 文件链接，拒绝仓库首页和本机地址', () => {
    expect(
      subscriptionUrl('https://github.com/org/repo/blob/main/feed.txt')
    ).toBe('https://raw.githubusercontent.com/org/repo/main/feed.txt');
    for (const value of [
      'https://github.com/org/repo',
      'https://127.0.0.1/',
      'http://demo.example/feed',
      'https://user:pass@demo.example',
    ]) {
      expect(() => subscriptionUrl(value)).toThrow();
    }
  });

  it('按标识和地址去重，更新时保留排序、禁用状态和非订阅源', () => {
    const local = { ...site, key: 'local', from: 'config' as const };
    const manual = {
      ...site,
      key: 'manual',
      from: 'custom' as const,
      api: 'https://manual.example/api',
    };
    const other = { ...site, api: 'https://other.example/api' };
    const first = mergeSubscription([local, manual], {
      local: other,
      dup: { ...site, api: site.api + '/' },
      abc: other,
      old: { ...site, api: 'https://old.example/api' },
    });
    expect(first.skipped).toBe(2);
    expect(first.added).toHaveLength(2);
    const edited = { ...other, name: '已更新' };
    const next = mergeSubscription(
      [local, { ...first.added[0], disabled: true }, manual, first.added[1]],
      { abc: edited }
    );
    expect(next.removed.map((s) => s.key)).toEqual(['old']);
    expect(next.sources).toEqual([
      local,
      expect.objectContaining({ ...edited, disabled: true }),
      manual,
    ]);
    expect(mergeSubscription(next.sources, { abc: edited })).toMatchObject({
      added: [],
      removed: [],
      changed: [],
    });
  });

  it('拒绝空列表和含无效地址的订阅', () => {
    for (const value of [
      {},
      [],
      undefined,
      { abc: site, bad: { ...site, api: 'http://localhost/' } },
      { abc: { ...site, detail: 'javascript:alert(1)' } },
    ]) {
      expect(() => mergeSubscription([], value)).toThrow();
    }
  });
});
