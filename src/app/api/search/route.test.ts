/** @jest-environment node */
import type { NextRequest } from 'next/server';

import { getConfig } from '@/lib/config';
import { getDetailFromApi, searchFromApi } from '@/lib/downstream';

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
function request(username: string, query = 'q=test') {
  return {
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
