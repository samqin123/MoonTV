import { NextRequest, NextResponse } from 'next/server';

import { clearAuthCookies } from '@/lib/auth';

export const runtime = 'edge';

export async function POST(request: NextRequest) {
  const response = NextResponse.json({ ok: true });
  clearAuthCookies(response, request);
  return response;
}
