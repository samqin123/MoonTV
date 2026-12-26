import type { NextRequest } from 'next/server';

import type { AdminConfig } from './admin.types';
import { getAuthInfoFromCookie } from './auth';
import type { ApiSite } from './config';

export const sourceHeaders = { 'Cache-Control': 'private, no-store' };

// 中间件验证登录签名。权限只取当前配置，不信任 cookie 里的角色或组信息。
export function requestSources(config: AdminConfig, request: NextRequest) {
  return sourcesForUser(config, getAuthInfoFromCookie(request)?.username);
}

export function sourcesForUser(
  config: AdminConfig,
  username: string | undefined
): ApiSite[] {
  let allowed: Set<string> | undefined;
  if (
    (process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage') !== 'localstorage'
  ) {
    if (!username) return [];
    if (username !== process.env.USERNAME) {
      const user = config.UserConfig.Users.find((u) => u.username === username);
      if (!user || user.banned) return [];
      if (user.role !== 'admin' && user.groupId !== undefined) {
        const group = config.UserConfig.Groups?.find(
          (g) => g.id === user.groupId
        );
        // 组为空或已丢失时，不能回退到全部源。
        allowed = new Set(group?.sourceKeys ?? []);
      }
    }
  }
  return config.SourceConfig.filter(
    (s) => !s.disabled && (!allowed || allowed.has(s.key))
  ).map(({ key, name, api, detail }) => ({ key, name, api, detail }));
}
