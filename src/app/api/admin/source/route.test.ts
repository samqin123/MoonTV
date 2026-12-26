/** @jest-environment node */
import type { NextRequest } from 'next/server';

import type { AdminConfig } from '@/lib/admin.types';
import { getConfig } from '@/lib/config';
import { getStorage } from '@/lib/db';

import { POST } from './route';

jest.mock('next/server', () => ({
  NextResponse: {
    json: (data: unknown, init?: { status?: number }) => ({
      data,
      status: init?.status ?? 200,
    }),
  },
}));
jest.mock('@/lib/db', () => ({ getStorage: jest.fn() }));
jest.mock('@/lib/config', () => ({ getConfig: jest.fn() }));

describe('视频源订阅管理', () => {
  const originalEnv = process.env;
  const write = jest.fn();
  const url = 'https://feed.example/list.json';
  const sites = { foo: { api: 'https://foo.example/api', name: '测试' } };
  const body = { action: 'subscribe', previous: null, url, sites };
  let config: AdminConfig;

  function send(data: unknown, username = 'owner') {
    return POST({
      cookies: { get: () => ({ value: JSON.stringify({ username }) }) },
      headers: { get: () => 'application/json' },
      json: async () => data,
    } as unknown as NextRequest);
  }

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      NEXT_PUBLIC_STORAGE_TYPE: 'd1',
      USERNAME: 'owner',
    };
    config = {
      SourceConfig: [
        {
          key: 'own',
          name: '保留',
          api: 'https://own.example/api',
          from: 'custom',
        },
      ],
      UserConfig: {
        AllowRegister: false,
        Users: [{ username: 'admin', role: 'admin' }],
      },
    } as AdminConfig;
    write.mockReset();
    (getConfig as jest.Mock).mockResolvedValue(config);
    (getStorage as jest.Mock).mockReturnValue({ setAdminConfig: write });
  });
  afterEach(() => {
    process.env = originalEnv;
  });

  it('保存、拒绝过期更新并只取消订阅源', async () => {
    expect((await send(body, 'admin')).status).toBe(200);
    expect(write.mock.calls[0][0].SourceSubscription.url).toBe(url);
    expect(config.SourceConfig.map((s) => s.key)).toEqual(['own', 'foo']);
    expect((await send(body)).status).toBe(409);
    expect(
      (
        await send({
          action: 'unsubscribe',
          previous: config.SourceSubscription?.updatedAt,
        })
      ).status
    ).toBe(200);
    expect(write).toHaveBeenCalledTimes(2);
    expect(config.SourceSubscription).toBeUndefined();
    expect(config.SourceConfig.map((s) => s.key)).toEqual(['own']);
  });

  it('拒绝普通用户和无效列表，不写入数据库', async () => {
    expect((await send(body, 'viewer')).status).toBe(401);
    expect((await send({ ...body, sites: {} })).status).toBe(400);
    expect(write).not.toHaveBeenCalled();
  });

  it('移除源或同 KEY 订阅地址变更时撤销原授权', async () => {
    await send(body);
    config.UserConfig.Groups = [
      { id: 'g', name: '测试组', sourceKeys: ['own', 'foo'] },
    ];
    await send({
      ...body,
      previous: config.SourceSubscription?.updatedAt,
      sites: { foo: { name: '新源', api: 'https://new.example/api' } },
    });
    expect(config.UserConfig.Groups[0].sourceKeys).toEqual(['own']);
    await send({ action: 'delete', key: 'own' });
    expect(config.UserConfig.Groups[0].sourceKeys).toEqual([]);
  });
});
