/* eslint-disable no-console,@typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from 'next/server';

import { applyAuthCookies, clearAuthCookies } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { db } from '@/lib/db';
import { createRateLimiter, getClientIp } from '@/lib/rateLimit';
import { createSessionPayload, timingSafeEqual } from '@/lib/session';

export const runtime = 'edge';

// 读取存储类型环境变量，默认 localstorage
const STORAGE_TYPE =
  (process.env.NEXT_PUBLIC_STORAGE_TYPE as
    | 'localstorage'
    | 'redis'
    | 'd1'
    | 'upstash'
    | undefined) || 'localstorage';

// 简单的登录失败限流（单实例内存计数，边缘多实例下为尽力而为）
const loginLimiter = createRateLimiter({ limit: 10, windowMs: 60 * 1000 });

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  if (loginLimiter.isLimited(ip)) {
    return NextResponse.json(
      { error: '尝试次数过多，请稍后再试' },
      { status: 429 }
    );
  }

  try {
    // 本地 / localStorage 模式——仅校验固定密码
    if (STORAGE_TYPE === 'localstorage') {
      const envPassword = process.env.PASSWORD;

      // 未配置 PASSWORD 时直接放行
      if (!envPassword) {
        const response = NextResponse.json({ ok: true });
        clearAuthCookies(response, req);
        return response;
      }

      const { password } = await req.json();
      if (typeof password !== 'string') {
        return NextResponse.json({ error: '密码不能为空' }, { status: 400 });
      }

      if (!timingSafeEqual(password, envPassword)) {
        loginLimiter.record(ip);
        return NextResponse.json(
          { ok: false, error: '密码错误' },
          { status: 401 }
        );
      }

      loginLimiter.reset(ip);
      // 验证成功，设置认证 cookie（仅签名，不包含明文密码）
      const response = NextResponse.json({ ok: true });
      const payload = await createSessionPayload({
        role: 'user',
        secret: envPassword,
      });
      applyAuthCookies(response, req, payload);
      return response;
    }

    // 数据库 / redis 模式——校验用户名并尝试连接数据库
    const { username, password } = await req.json();

    if (!username || typeof username !== 'string') {
      return NextResponse.json({ error: '用户名不能为空' }, { status: 400 });
    }
    if (!password || typeof password !== 'string') {
      return NextResponse.json({ error: '密码不能为空' }, { status: 400 });
    }

    const secret = process.env.PASSWORD || '';

    // 可能是站长，直接读环境变量
    if (
      username === process.env.USERNAME &&
      secret &&
      timingSafeEqual(password, secret)
    ) {
      loginLimiter.reset(ip);
      const response = NextResponse.json({ ok: true });
      // 读取站长的会话版本（若存在）：修改密码后旧会话立即失效
      let ownerVer = 0;
      try {
        const ownerConfig = await getConfig();
        ownerVer =
          ownerConfig.UserConfig.Users.find((u) => u.username === username)
            ?.sessionVersion ?? 0;
      } catch {
        ownerVer = 0;
      }
      const payload = await createSessionPayload({
        username,
        role: 'owner',
        secret,
        ver: ownerVer,
      });
      applyAuthCookies(response, req, payload);
      return response;
    } else if (username === process.env.USERNAME) {
      loginLimiter.record(ip);
      return NextResponse.json({ error: '用户名或密码错误' }, { status: 401 });
    }

    const config = await getConfig();
    const user = config.UserConfig.Users.find((u) => u.username === username);
    if (user && user.banned) {
      return NextResponse.json({ error: '用户被封禁' }, { status: 401 });
    }

    // 校验用户密码
    try {
      const pass = await db.verifyUser(username, password);
      if (!pass) {
        loginLimiter.record(ip);
        return NextResponse.json(
          { error: '用户名或密码错误' },
          { status: 401 }
        );
      }

      loginLimiter.reset(ip);
      // 验证成功，设置认证 cookie
      const response = NextResponse.json({ ok: true });
      const payload = await createSessionPayload({
        username,
        role: user?.role || 'user',
        secret,
        ver: user?.sessionVersion ?? 0,
      });
      applyAuthCookies(response, req, payload);
      return response;
    } catch (err) {
      console.error('数据库验证失败', err);
      return NextResponse.json({ error: '数据库错误' }, { status: 500 });
    }
  } catch (error) {
    console.error('登录接口异常', error);
    return NextResponse.json({ error: '服务器错误' }, { status: 500 });
  }
}
