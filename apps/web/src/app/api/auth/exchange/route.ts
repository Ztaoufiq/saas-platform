import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  TENANT_COOKIE,
} from '@/lib/auth';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';

interface ExchangeResponse {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  refreshExpiresIn: number;
  user: {
    tenantId: string;
  };
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  let code: string;
  try {
    const body = (await req.json()) as { code?: unknown };
    code = typeof body.code === 'string' ? body.code : '';
  } catch {
    return NextResponse.json(
      { error: 'Échange de code invalide' },
      { status: 400 },
    );
  }

  if (!code) {
    return NextResponse.json(
      { error: 'Échange de code invalide' },
      { status: 400 },
    );
  }

  const response = await fetch(`${API_URL}/auth/exchange`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
    cache: 'no-store',
  });

  if (!response.ok) {
    return NextResponse.json(
      { error: 'Échange de code invalide' },
      { status: 401 },
    );
  }

  const result = (await response.json()) as ExchangeResponse;

  const cookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge: result.expiresIn,
  };

  // The refresh token is scoped to the auth API routes and lives longer
  // than the access token (its lifetime comes from the API).
  const refreshTokenCookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/api/auth',
    maxAge: result.refreshExpiresIn,
  };

  const cookieStore = await cookies();
  cookieStore.set(ACCESS_TOKEN_COOKIE, result.accessToken, cookieOptions);
  cookieStore.set(TENANT_COOKIE, result.user.tenantId, cookieOptions);
  cookieStore.set(
    REFRESH_TOKEN_COOKIE,
    result.refreshToken,
    refreshTokenCookieOptions,
  );

  return NextResponse.json({ ok: true });
}
