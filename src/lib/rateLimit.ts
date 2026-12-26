/**
 * 轻量内存限流器（边缘多实例下为尽力而为，单 isolate 内有效）
 */
import type { NextRequest } from 'next/server';

export interface RateLimiter {
  isLimited(key: string): boolean;
  record(key: string): void;
  reset(key: string): void;
}

interface AttemptRecord {
  count: number;
  resetAt: number;
}

export function createRateLimiter(options: {
  limit: number;
  windowMs: number;
  maxKeys?: number;
}): RateLimiter {
  const { limit, windowMs, maxKeys = 5000 } = options;
  const attempts = new Map<string, AttemptRecord>();

  return {
    isLimited(key: string): boolean {
      const record = attempts.get(key);
      if (!record || record.resetAt <= Date.now()) return false;
      return record.count >= limit;
    },
    record(key: string): void {
      const now = Date.now();
      const record = attempts.get(key);
      if (!record || record.resetAt <= now) {
        attempts.set(key, { count: 1, resetAt: now + windowMs });
      } else {
        record.count += 1;
      }
      if (attempts.size > maxKeys) {
        attempts.clear();
      }
    },
    reset(key: string): void {
      attempts.delete(key);
    },
  };
}

/** 获取客户端 IP（Cloudflare / 常见反代头） */
export function getClientIp(req: NextRequest): string {
  return (
    req.headers.get('cf-connecting-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip') ||
    'unknown'
  );
}
