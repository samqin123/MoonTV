/* eslint-disable @typescript-eslint/no-explicit-any,no-console */

import { NextRequest, NextResponse } from 'next/server';

import type { AdminConfig } from '@/lib/admin.types';
import { getAuthInfoFromCookie } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { getStorage } from '@/lib/db';
import { mergeSubscription, subscriptionUrl } from '@/lib/source-subscription';
import { IStorage } from '@/lib/types';

export const runtime = 'edge';

// 支持的操作类型
const actions = [
  'add',
  'disable',
  'enable',
  'delete',
  'sort',
  'subscribe',
  'unsubscribe',
] as const;
type Action = (typeof actions)[number];

interface BaseBody {
  action?: Action;
}

// 删除源或订阅更换同 KEY 的 API 时，不能把旧授权转给新地址。
function retainSourceGrants(
  config: AdminConfig,
  sources: AdminConfig['SourceConfig']
) {
  const previous = new Map(config.SourceConfig.map((s) => [s.key, s.api]));
  const retained = new Set(
    sources.filter((s) => previous.get(s.key) === s.api).map((s) => s.key)
  );
  return {
    ...config.UserConfig,
    Groups: config.UserConfig.Groups?.map((group) => ({
      ...group,
      sourceKeys: group.sourceKeys.filter((key) => retained.has(key)),
    })),
  };
}

export async function POST(request: NextRequest) {
  const storageType = process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage';
  if (storageType === 'localstorage') {
    return NextResponse.json(
      {
        error: '不支持本地存储进行管理员配置',
      },
      { status: 400 }
    );
  }

  try {
    const body = (await request.json()) as BaseBody & Record<string, any>;
    const { action } = body;

    const authInfo = getAuthInfoFromCookie(request);
    if (!authInfo || !authInfo.username) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const username = authInfo.username;

    // 基础校验
    if (!username || !action || !actions.includes(action)) {
      return NextResponse.json({ error: '参数格式错误' }, { status: 400 });
    }

    // 获取配置与存储
    const adminConfig = await getConfig();
    const storage: IStorage | null = getStorage();

    // 权限与身份校验
    if (username !== process.env.USERNAME) {
      const userEntry = adminConfig.UserConfig.Users.find(
        (u) => u.username === username
      );
      if (!userEntry || userEntry.banned || userEntry.role !== 'admin') {
        return NextResponse.json({ error: '权限不足' }, { status: 401 });
      }
    }

    switch (action) {
      case 'subscribe':
      case 'unsubscribe': {
        if (
          !request.headers.get('content-type')?.startsWith('application/json')
        ) {
          return NextResponse.json(
            { error: '请使用 JSON 提交订阅' },
            { status: 415 }
          );
        }
        if (
          body.previous !== (adminConfig.SourceSubscription?.updatedAt ?? null)
        ) {
          return NextResponse.json(
            { error: '订阅已变更，请刷新页面后重试' },
            { status: 409 }
          );
        }
        const updated = { ...adminConfig };
        if (action === 'unsubscribe') {
          delete updated.SourceSubscription;
          updated.SourceConfig = adminConfig.SourceConfig.filter(
            (s) => s.from !== 'subscription'
          );
        } else {
          try {
            updated.SourceSubscription = {
              url: subscriptionUrl(body.url),
              updatedAt: new Date().toISOString(),
            };
            updated.SourceConfig = mergeSubscription(
              adminConfig.SourceConfig,
              body.sites
            ).sources;
          } catch (error) {
            return NextResponse.json(
              { error: (error as Error).message },
              { status: 400 }
            );
          }
        }
        updated.UserConfig = retainSourceGrants(
          adminConfig,
          updated.SourceConfig
        );
        await storage.setAdminConfig(updated);
        // Docker 模式会复用内存中的配置，写入成功后再更新。
        adminConfig.SourceConfig = updated.SourceConfig;
        adminConfig.UserConfig = updated.UserConfig;
        adminConfig.SourceSubscription = updated.SourceSubscription;
        return NextResponse.json({ ok: true });
      }
      case 'add': {
        const { key, name, api, detail } = body as {
          key?: string;
          name?: string;
          api?: string;
          detail?: string;
        };
        if (!key || !name || !api) {
          return NextResponse.json({ error: '缺少必要参数' }, { status: 400 });
        }
        if (adminConfig.SourceConfig.some((s) => s.key === key)) {
          return NextResponse.json({ error: '该源已存在' }, { status: 400 });
        }
        adminConfig.SourceConfig.push({
          key,
          name,
          api,
          detail,
          from: 'custom',
          disabled: false,
        });
        break;
      }
      case 'disable': {
        const { key } = body as { key?: string };
        if (!key)
          return NextResponse.json({ error: '缺少 key 参数' }, { status: 400 });
        const entry = adminConfig.SourceConfig.find((s) => s.key === key);
        if (!entry)
          return NextResponse.json({ error: '源不存在' }, { status: 404 });
        entry.disabled = true;
        break;
      }
      case 'enable': {
        const { key } = body as { key?: string };
        if (!key)
          return NextResponse.json({ error: '缺少 key 参数' }, { status: 400 });
        const entry = adminConfig.SourceConfig.find((s) => s.key === key);
        if (!entry)
          return NextResponse.json({ error: '源不存在' }, { status: 404 });
        entry.disabled = false;
        break;
      }
      case 'delete': {
        const { key } = body as { key?: string };
        if (!key)
          return NextResponse.json({ error: '缺少 key 参数' }, { status: 400 });
        const idx = adminConfig.SourceConfig.findIndex((s) => s.key === key);
        if (idx === -1)
          return NextResponse.json({ error: '源不存在' }, { status: 404 });
        const entry = adminConfig.SourceConfig[idx];
        if (entry.from !== 'custom') {
          return NextResponse.json({ error: '该源不可删除' }, { status: 400 });
        }
        const sources = adminConfig.SourceConfig.filter((s) => s.key !== key);
        const users = retainSourceGrants(adminConfig, sources);
        await storage.setAdminConfig({
          ...adminConfig,
          SourceConfig: sources,
          UserConfig: users,
        });
        adminConfig.SourceConfig = sources;
        adminConfig.UserConfig = users;
        return NextResponse.json({ ok: true });
      }
      case 'sort': {
        const { order } = body as { order?: string[] };
        if (!Array.isArray(order)) {
          return NextResponse.json(
            { error: '排序列表格式错误' },
            { status: 400 }
          );
        }
        const map = new Map(adminConfig.SourceConfig.map((s) => [s.key, s]));
        const newList: typeof adminConfig.SourceConfig = [];
        order.forEach((k) => {
          const item = map.get(k);
          if (item) {
            newList.push(item);
            map.delete(k);
          }
        });
        // 未在 order 中的保持原顺序
        adminConfig.SourceConfig.forEach((item) => {
          if (map.has(item.key)) newList.push(item);
        });
        adminConfig.SourceConfig = newList;
        break;
      }
      default:
        return NextResponse.json({ error: '未知操作' }, { status: 400 });
    }

    // 持久化到存储
    if (storage && typeof (storage as any).setAdminConfig === 'function') {
      await (storage as any).setAdminConfig(adminConfig);
    }

    return NextResponse.json(
      { ok: true },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (error) {
    console.error('视频源管理操作失败:', error);
    return NextResponse.json(
      {
        error: '视频源管理操作失败',
        details: (error as Error).message,
      },
      { status: 500 }
    );
  }
}
