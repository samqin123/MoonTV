import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { getStorage } from '@/lib/db';

export const runtime = 'edge';

const groupId = z.string().min(1);
const command = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('save'),
    groupId: groupId.optional(),
    name: z.string().trim().min(1).max(40),
    sourceKeys: z.array(z.string().min(1)),
  }),
  z.object({ action: z.literal('delete'), groupId }),
  z.object({ action: z.literal('default'), groupId: groupId.nullable() }),
  z.object({
    action: z.literal('assign'),
    groupId: groupId.nullable(),
    username: z.string().min(1),
  }),
]);

function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

export async function POST(request: NextRequest) {
  if (
    (process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage') === 'localstorage'
  )
    return fail('本地存储模式不支持用户组');
  const actor = getAuthInfoFromCookie(request)?.username;
  if (!actor) return fail('请先登录', 401);
  if (!request.headers.get('content-type')?.startsWith('application/json'))
    return fail('请使用 JSON 提交', 415);
  try {
    const config = await getConfig();
    const users = { ...config.UserConfig };
    const admin = users.Users.find((u) => u.username === actor);
    if (
      actor !== process.env.USERNAME &&
      (admin?.role !== 'admin' || admin.banned)
    )
      return fail('权限不足', 403);

    const parsed = command.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return fail('用户组参数不正确');
    const data = parsed.data;
    const groups = users.Groups ?? [];
    const id = data.groupId;
    if (id && !groups.some((g) => g.id === id))
      return fail('用户组不存在，请刷新后重试', 404);

    switch (data.action) {
      case 'save': {
        if (groups.some((g) => g.id !== id && g.name === data.name))
          return fail('该用户组名称已存在');
        const keys = new Set(config.SourceConfig.map((s) => s.key));
        if (data.sourceKeys.some((key) => !keys.has(key)))
          return fail('视频源已变更，请刷新后重试');
        const group = {
          id: id ?? crypto.randomUUID(),
          name: data.name,
          sourceKeys: Array.from(new Set(data.sourceKeys)),
        };
        users.Groups = id
          ? groups.map((g) => (g.id === id ? group : g))
          : [...groups, group];
        break;
      }
      case 'delete':
        if (
          users.defaultGroupId === id ||
          users.Users.some((u) => u.groupId === id)
        )
          return fail('请先转移组内用户并取消默认组设置', 409);
        users.Groups = groups.filter((g) => g.id !== id);
        break;
      case 'default':
        users.defaultGroupId = id ?? undefined;
        break;
      case 'assign': {
        const target = users.Users.find((u) => u.username === data.username);
        if (
          !target ||
          target.role !== 'user' ||
          target.username === process.env.USERNAME
        )
          return fail('只能为普通用户分组');
        users.Users = users.Users.map((u) =>
          u === target ? { ...u, groupId: id ?? undefined } : u
        );
        break;
      }
    }
    await getStorage().setAdminConfig({ ...config, UserConfig: users });
    config.UserConfig = users;
    return NextResponse.json({ ok: true });
  } catch {
    return fail('用户组保存失败，请重试', 500);
  }
}
