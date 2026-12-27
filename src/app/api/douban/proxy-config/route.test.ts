/** @jest-environment node */
import type { NextRequest } from 'next/server';

import { getConfig } from '@/lib/config';
import { getStorage } from '@/lib/db';
import { defaults } from '@/lib/douban-proxy';

import { GET } from './route';
import { POST } from '../../admin/site/route';

jest.mock('next/server', () => ({
  NextResponse: {
    json: (data: unknown, init?: ResponseInit) => ({
      status: init?.status ?? 200,
      json: async () => data,
    }),
  },
}));
jest.mock('@/lib/config', () => ({ getConfig: jest.fn() }));
jest.mock('@/lib/db', () => ({ getStorage: jest.fn() }));

it('D1 保存站点代理，拒绝非法配置，客户端只收到启用的前缀', async () => {
  const env = process.env;
  process.env = { ...env, NEXT_PUBLIC_STORAGE_TYPE: 'd1', USERNAME: 'owner' };
  try {
    const site = {
      SiteName: 'MoonTV',
      Announcement: '',
      SearchDownstreamMaxPage: 1,
      SiteInterfaceCacheTime: 7200,
      DisableYellowFilter: false,
      ImageProxy: '/api/image-proxy?url=',
      DoubanProxy: '',
    };
    const config = { SiteConfig: site, UserConfig: { Users: [] } };
    (getConfig as jest.Mock).mockResolvedValue(config);
    const write = jest.fn();
    (getStorage as jest.Mock).mockReturnValue({ setAdminConfig: write });
    const save = (data: string) =>
      POST({
        cookies: {
          get: () => ({ value: JSON.stringify({ username: 'owner' }) }),
        },
        json: async () => ({
          ...site,
          DoubanRoutes: {
            ...defaults,
            data,
            dataUrl: 'https://old.example/?url=',
          },
        }),
      } as unknown as NextRequest);
    expect((await save('direct')).status).toBe(400);
    expect(write).not.toHaveBeenCalled();
    expect((await save('ali')).status).toBe(200);
    expect(write.mock.calls[0][0].SiteConfig.DoubanRoutes.data).toBe('ali');
    expect(await (await GET()).json()).toEqual({
      ...defaults,
      data: 'ali',
      image: 'server',
    });
  } finally {
    process.env = env;
  }
});
