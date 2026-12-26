/** @jest-environment node */
import { webcrypto } from 'crypto';
import type { NextRequest } from 'next/server';

import type { AdminConfig } from '@/lib/admin.types';
import { getConfig } from '@/lib/config';
import { getStorage } from '@/lib/db';

import { POST } from './route';
import { POST as manageUser } from '../user/route';

jest.mock('next/server', () => ({
  NextResponse: {
    json: (data: unknown, init?: ResponseInit) => ({
      data,
      status: init?.status ?? 200,
    }),
  },
}));
jest.mock('@/lib/config', () => ({ getConfig: jest.fn() }));
jest.mock('@/lib/db', () => ({ getStorage: jest.fn() }));

const originalEnv = process.env;
// Jest 27 的 Node 环境默认未提供 Edge 的 Web Crypto 全局变量。
Object.defineProperty(globalThis, 'crypto', {
  value: webcrypto,
  configurable: true,
});
const write = jest.fn();
const register = jest.fn();
let config: AdminConfig;
function request(data: object, username = 'admin') {
  return {
    cookies: { get: () => ({ value: JSON.stringify({ username }) }) },
    headers: { get: () => 'application/json' },
    json: async () => data,
  } as unknown as NextRequest;
}
const save = { action: 'save', name: '家庭', sourceKeys: ['a', 'a'] };
beforeEach(() => {
  process.env = {
    ...originalEnv,
    NEXT_PUBLIC_STORAGE_TYPE: 'd1',
    USERNAME: 'owner',
  };
  config = {
    UserConfig: {
      AllowRegister: false,
      Users: [
        { username: 'admin', role: 'admin' },
        { username: 'viewer', role: 'user' },
        { username: 'banned', role: 'admin', banned: true },
      ],
    },
    SourceConfig: [
      { key: 'a', api: 'https://example.com', name: 'A', from: 'config' },
    ],
  } as AdminConfig;
  write.mockReset();
  register.mockReset();
  (getConfig as jest.Mock).mockResolvedValue(config);
  (getStorage as jest.Mock).mockReturnValue({
    setAdminConfig: write,
    registerUser: register,
  });
});
afterEach(() => {
  process.env = originalEnv;
});

it('创建、分配、编辑、解除分配后删除用户组', async () => {
  expect((await POST(request(save, 'owner'))).status).toBe(200);
  const group = config.UserConfig.Groups?.[0];
  expect(group?.sourceKeys).toEqual(['a']);
  const groupId = group?.id;
  const assign = { action: 'assign', groupId, username: 'viewer' };
  expect((await POST(request(assign))).status).toBe(200);
  expect(config.UserConfig.Users[1].groupId).toBe(groupId);
  expect(
    (await POST(request({ ...save, name: '儿童', groupId, sourceKeys: [] })))
      .status
  ).toBe(200);
  expect(config.UserConfig.Groups).toEqual([
    { name: '儿童', id: groupId, sourceKeys: [] },
  ]);
  expect((await POST(request({ action: 'delete', groupId }))).status).toBe(409);
  await POST(request({ ...assign, groupId: null }));
  expect(config.UserConfig.Users[1].groupId).toBeUndefined();
  expect((await POST(request({ action: 'delete', groupId }))).status).toBe(200);
  expect(config.UserConfig.Groups).toEqual([]);
});

it('默认组仅分配给新用户并防止误删除', async () => {
  await POST(request(save));
  const groupId = config.UserConfig.Groups?.[0].id;
  expect((await POST(request({ action: 'default', groupId }))).status).toBe(
    200
  );
  expect((await POST(request({ action: 'delete', groupId }))).status).toBe(409);
  const add = {
    action: 'add',
    targetUsername: 'new',
    targetPassword: 'example',
  };
  expect((await manageUser(request(add))).status).toBe(200);
  expect(config.UserConfig.Users[3].groupId).toBe(groupId);
  expect(config.UserConfig.Users[1].groupId).toBeUndefined();
  expect(
    (
      await manageUser(
        request({ ...add, targetUsername: 'other', groupId: 'gone' })
      )
    ).status
  ).toBe(400);
  expect(register).toHaveBeenCalledTimes(1);
});

it('拒绝越权、未知源、重复名称和无效分组，写入失败不更新内存', async () => {
  config.UserConfig.Groups = [{ id: 'old', name: '家庭', sourceKeys: [] }];
  for (const actor of ['viewer', 'banned']) {
    expect((await POST(request(save, actor))).status).toBe(403);
  }
  expect((await POST(request(save))).status).toBe(400);
  expect(
    (await POST(request({ ...save, name: '新组', sourceKeys: ['bad'] }))).status
  ).toBe(400);
  expect(
    (
      await POST(
        request({ action: 'assign', username: 'admin', groupId: 'old' })
      )
    ).status
  ).toBe(400);
  expect(
    (
      await POST(
        request({ action: 'assign', username: 'viewer', groupId: 'gone' })
      )
    ).status
  ).toBe(404);
  expect(write).not.toHaveBeenCalled();
  write.mockRejectedValueOnce(new Error('offline'));
  expect((await POST(request({ ...save, groupId: 'old' }))).status).toBe(500);
  expect(config.UserConfig.Groups[0].sourceKeys).toEqual([]);
});
