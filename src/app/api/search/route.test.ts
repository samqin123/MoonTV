/** @jest-environment node */
import type { NextRequest } from 'next/server';
import { ReadableStream as NodeStream } from 'stream/web';
import { TextDecoder as Decoder, TextEncoder as Encoder } from 'util';

import { getConfig } from '@/lib/config';
import { getDetailFromApi, searchFromApi } from '@/lib/downstream';
import { readSearchStream } from '@/lib/search-stream';

import { GET as one } from './one/route';
import { GET as resources } from './resources/route';
import { GET } from './route';
import { GET as detail } from '../detail/route';

jest.mock('next/server', () => ({
  NextResponse: {
    json: (data: unknown, init: ResponseInit) => ({
      status: init.status ?? 200,
      headers: init.headers,
      json: async () => data,
    }),
  },
}));
jest.mock('@/lib/config', () => ({
  getConfig: jest.fn(),
}));
jest.mock('@/lib/downstream', () => ({
  searchFromApi: jest.fn(),
  getDetailFromApi: jest.fn(),
}));

const originalEnv = process.env;
// Jest 27 没有内置浏览器流和 Response。
Object.assign(globalThis, {
  ReadableStream: NodeStream,
  TextDecoder: Decoder,
  TextEncoder: Encoder,
  Response: class {
    constructor(public body: ReadableStream, public init: ResponseInit) {}
  },
});
function request(username: string, query = 'q=test') {
  return {
    signal: new AbortController().signal,
    url: 'https://example.org/api/search?' + query,
    cookies: {
      get: () => ({ value: JSON.stringify({ username, role: 'owner' }) }),
    },
  } as unknown as NextRequest;
}
beforeEach(() => {
  process.env = {
    ...originalEnv,
    NEXT_PUBLIC_STORAGE_TYPE: 'd1',
    USERNAME: 'owner',
  };
  jest.clearAllMocks();
  (getConfig as jest.Mock).mockResolvedValue({
    UserConfig: {
      Groups: [
        { id: 'g', sourceKeys: ['feed', 'disabled'] },
        { id: 'empty', sourceKeys: [] },
      ],
      Users: [
        { username: 'admin', role: 'admin' },
        { username: 'user', role: 'user' },
        { username: 'limited', role: 'user', groupId: 'g' },
        { username: 'empty', role: 'user', groupId: 'empty' },
        { username: 'missing', role: 'user', groupId: 'gone' },
        { username: 'banned', role: 'user', banned: true },
      ],
    },
    SourceConfig: [
      { key: 'built-in', from: 'config' },
      { key: 'manual', from: 'custom' },
      { key: 'feed', from: 'subscription' },
      { key: 'disabled', from: 'subscription', disabled: true },
    ],
    SiteConfig: { DisableYellowFilter: false },
  });
  (searchFromApi as jest.Mock).mockImplementation(async ({ key }) => [
    { source: key, title: '同一部电影' },
  ]);
});
afterEach(() => {
  process.env = originalEnv;
});

it('自动模式按站点设置返回 JSON，个人开启时只推送本组过滤后的结果', async () => {
  const config = await getConfig();
  config.SiteConfig.FluidSearch = false;
  const json = await GET(request('limited', 'q=test&stream=auto'));
  expect((await json.json()).results).toHaveLength(1);
  (searchFromApi as jest.Mock).mockResolvedValueOnce([
    { title: '允许' },
    { title: '过滤', type_name: '福利' },
  ]);
  const response = await GET(request('limited', 'q=test&stream=1'));
  if (!response.body) throw new Error('缺少流式响应');
  const update = jest.fn();
  const summary = await readSearchStream(
    response.body,
    new AbortController().signal,
    update
  );
  expect(summary).toEqual({ total: 1, failed: 0 });
  expect(update).toHaveBeenLastCalledWith([{ title: '允许' }], {
    completed: 1,
    total: 1,
    failed: 0,
  });
});

it('慢源完成前已收到快源结果，失败源计入进度，最终按配置顺序聚合', async () => {
  let finish: () => void = () => undefined;
  (searchFromApi as jest.Mock)
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve([{ title: '慢源' }]);
        })
    )
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce([{ title: '快源' }]);
  const response = await GET(request('user', 'q=test&stream=auto'));
  if (!response.body) throw new Error('缺少流式响应');
  const update = jest.fn();
  const done = readSearchStream(
    response.body,
    new AbortController().signal,
    update
  );
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(update).toHaveBeenLastCalledWith([{ title: '快源' }], {
    completed: 2,
    total: 3,
    failed: 1,
  });
  finish();
  await expect(done).resolves.toEqual({ total: 3, failed: 1 });
  expect(update).toHaveBeenLastCalledWith(
    [{ title: '慢源' }, { title: '快源' }],
    { completed: 3, total: 3, failed: 1 }
  );
});

it('中文字符跨分块且连接中断时保留已返回的结果', async () => {
  const encoded = new TextEncoder().encode(
    'data: {"type":"start","total":2}\n\ndata: {"type":"source","index":1,"results":[{"title":"电影"}]}\n\n'
  );
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      encoded.forEach((byte) => controller.enqueue(Uint8Array.of(byte)));
      controller.close();
    },
  });
  const update = jest.fn();
  await expect(
    readSearchStream(stream, new AbortController().signal, update)
  ).rejects.toThrow('中断');
  expect(update).toHaveBeenLastCalledWith([{ title: '电影' }], {
    completed: 1,
    total: 2,
    failed: 0,
  });
});

it('站长、管理员和未分组账号可以搜索所有启用源', async () => {
  for (const role of ['owner', 'admin', 'user']) {
    const response = await GET(request(role));
    const data = await response.json();
    expect(data.results.map((item: { source: string }) => item.source)).toEqual(
      ['built-in', 'manual', 'feed']
    );
  }
});

it('普通用户即使修改 cookie 角色也只能访问本组选中的启用源', async () => {
  const response = await GET(request('limited'));
  expect(response.headers).toMatchObject({
    'Cache-Control': 'private, no-store',
  });
  expect((await response.json()).results).toEqual([
    { source: 'feed', title: '同一部电影' },
  ]);
  expect(await (await resources(request('limited'))).json()).toMatchObject([
    { key: 'feed' },
  ]);
  expect(
    (await one(request('limited', 'q=test&resourceId=manual'))).status
  ).toBe(404);
  expect((await detail(request('limited', 'id=1&source=manual'))).status).toBe(
    400
  );
  expect(searchFromApi).toHaveBeenCalledTimes(1);
  expect(getDetailFromApi).not.toHaveBeenCalled();
  expect((await detail(request('limited', 'id=1&source=feed'))).status).toBe(
    200
  );
  expect(getDetailFromApi).toHaveBeenCalledWith(
    expect.objectContaining({ key: 'feed' }),
    '1'
  );
});

it.each(['empty', 'missing', 'banned', 'deleted', ''])(
  '无权限用户 %s 不发起任何源请求',
  async (username) => {
    expect((await (await GET(request(username))).json()).results).toEqual([]);
    expect(searchFromApi).not.toHaveBeenCalled();
  }
);

it('本地密码模式不需要用户组', async () => {
  process.env.NEXT_PUBLIC_STORAGE_TYPE = 'localstorage';
  expect(await (await resources(request(''))).json()).toHaveLength(3);
});
