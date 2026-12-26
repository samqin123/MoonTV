import { NextRequest } from 'next/server';

import { AuthInfo, getVerifiedAuthInfo } from '@/lib/auth';
import { getConfig, invalidateConfigCache } from '@/lib/config';
import { getStorage } from '@/lib/db';
import { isSessionVersionValid } from '@/lib/session';

/**
 * 数据 / 管理接口统一鉴权：
 * 1. 校验 Cookie 签名与过期时间（兼容旧版 Cookie）
 * 2. 数据库模式下额外校验用户状态：
 *    - 用户已被删除 / 封禁 → 拒绝
 *    - Cookie 中的会话版本（ver）与当前用户 sessionVersion 不一致 → 拒绝
 *      （修改 / 重置密码后 sessionVersion 递增，旧会话立即失效）
 *    - localstorage 模式无用户概念，仅做签名校验
 */
export async function getActiveAuthInfo(
  request: NextRequest
): Promise<AuthInfo | null> {
  const authInfo = await getVerifiedAuthInfo(request);
  if (!authInfo) return null;

  const storageType = process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage';
  if (storageType === 'localstorage') {
    return authInfo;
  }
  if (!authInfo.username) return null;

  try {
    const config = await getConfig();
    const user = config.UserConfig.Users.find(
      (u) => u.username === authInfo.username
    );
    if (!user) return null;
    if (user.banned) return null;
    if (!isSessionVersionValid(authInfo.ver, user.sessionVersion)) return null;
    return authInfo;
  } catch {
    // 配置读取失败时 fail-closed
    return null;
  }
}

/**
 * 递增指定用户的会话版本并持久化到配置，使其所有旧会话立即失效。
 * 用于修改 / 重置密码场景。
 */
export async function bumpUserSessionVersion(
  username: string
): Promise<boolean> {
  try {
    const config = await getConfig();
    const entry = config.UserConfig.Users.find((u) => u.username === username);
    if (!entry) return false;
    entry.sessionVersion = (entry.sessionVersion ?? 0) + 1;

    const storage = getStorage();
    if (storage && typeof storage.setAdminConfig === 'function') {
      await storage.setAdminConfig(config);
    }
    invalidateConfigCache();
    return true;
  } catch {
    return false;
  }
}
