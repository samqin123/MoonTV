/* eslint-disable no-console,@typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from 'next/server';

import { applyAuthCookies } from '@/lib/auth';
import { getConfig, invalidateConfigCache } from '@/lib/config';
import { db } from '@/lib/db';
import { createRateLimiter, getClientIp } from '@/lib/rateLimit';
import { createSessionPayload } from '@/lib/session';

export const runtime = 'edge';

// 读取存储类型环境变量，默认 localstorage
const STORAGE_TYPE =
  (process.env.NEXT_PUBLIC_STORAGE_TYPE as
    | 'localstorage'
    | 'redis'
    | 'd1'
    | 'upstash'
    | undefined) || 'localstorage';

const USERNAME_PATTERN = /^[a-zA-Z0-9_-]{3,32}$/;
const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_LENGTH = 128;

const registerLimiter = createRateLimiter({
  limit: 5,
  windowMs: 10 * 60 * 1000,
});

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  if (registerLimiter.isLimited(ip)) {
    return NextResponse.json(
      { error: '注册操作过于频繁，请稍后再试' },
      { status: 429 }
    );
  }

  try {
    // localstorage 模式下不支持注册
    if (STORAGE_TYPE === 'localstorage') {
      return NextResponse.json(
        { error: '当前模式不支持注册' },
        { status: 400 }
      );
    }

    const config = await getConfig();
    // 校验是否开放注册
    if (!config.UserConfig.AllowRegister) {
      return NextResponse.json({ error: '当前未开放注册' }, { status: 400 });
    }

    const { username, password } = await req.json();

    if (!username || typeof username !== 'string') {
      return NextResponse.json({ error: '用户名不能为空' }, { status: 400 });
    }
    if (!password || typeof password !== 'string') {
      return NextResponse.json({ error: '密码不能为空' }, { status: 400 });
    }
    if (!USERNAME_PATTERN.test(username)) {
      return NextResponse.json(
        { error: '用户名需为 3-32 位字母、数字、下划线或连字符' },
        { status: 400 }
      );
    }
    if (
      password.length < PASSWORD_MIN_LENGTH ||
      password.length > PASSWORD_MAX_LENGTH
    ) {
      return NextResponse.json(
        {
          error: `密码长度需为 ${PASSWORD_MIN_LENGTH}-${PASSWORD_MAX_LENGTH} 位`,
        },
        { status: 400 }
      );
    }

    // 检查是否和管理员重复
    if (username === process.env.USERNAME) {
      return NextResponse.json({ error: '用户已存在' }, { status: 400 });
    }

    try {
      // 检查用户是否已存在
      const exist = await db.checkUserExist(username);
      if (exist) {
        return NextResponse.json({ error: '用户已存在' }, { status: 400 });
      }

      await db.registerUser(username, password);

      // 添加到配置中并保存
      config.UserConfig.Users.push({
        username,
        role: 'user',
      });
      await db.saveAdminConfig(config);
      invalidateConfigCache();

      registerLimiter.record(ip);

      // 注册成功，设置认证 cookie
      const response = NextResponse.json({ ok: true });
      const payload = await createSessionPayload({
        username,
        role: 'user',
        secret: process.env.PASSWORD || '',
      });
      applyAuthCookies(response, req, payload);
      return response;
    } catch (err) {
      console.error('数据库注册失败', err);
      return NextResponse.json({ error: '数据库错误' }, { status: 500 });
    }
  } catch (error) {
    console.error('注册接口异常', error);
    return NextResponse.json({ error: '服务器错误' }, { status: 500 });
  }
}
