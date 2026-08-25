import { NextRequest, NextResponse } from 'next/server';
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  TENANT_COOKIE,
} from '@/lib/auth';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';

interface RefreshResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  refreshExpiresIn: number;
  user: {
    id: string;
    tenantId: string;
    email: string;
    role: string;
  };
}

function cookieOptions(path: string, maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path,
    maxAge,
  };
}

// Expired cookies with the exact paths they were set with, so the browser
// actually drops them.
function clearAuthCookies(response: NextResponse): NextResponse {
  response.cookies.set(ACCESS_TOKEN_COOKIE, '', cookieOptions('/', 0));
  response.cookies.set(TENANT_COOKIE, '', cookieOptions('/', 0));
  response.cookies.set(REFRESH_TOKEN_COOKIE, '', cookieOptions('/api/auth', 0));
  return response;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const refreshToken = req.cookies.get(REFRESH_TOKEN_COOKIE)?.value;

  if (!refreshToken) {
    return clearAuthCookies(
      NextResponse.json({ error: 'Session expirée' }, { status: 401 }),
    );
  }

  let apiResponse: Response;
  try {
    apiResponse = await fetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
      cache: 'no-store',
    });
  } catch {
    // API unreachable: keep the session cookies so the client can retry.
    return NextResponse.json(
      { error: 'Service indisponible' },
      { status: 503 },
    );
  }

  if (!apiResponse.ok) {
    // Invalid/expired/revoked refresh token: end the session client-side too.
    return clearAuthCookies(
      NextResponse.json({ error: 'Session expirée' }, { status: 401 }),
    );
  }

  const result = (await apiResponse.json()) as RefreshResponse;

  const response = NextResponse.json({ ok: true });
  response.cookies.set(
    ACCESS_TOKEN_COOKIE,
    result.accessToken,
    cookieOptions('/', result.expiresIn),
  );
  response.cookies.set(
    REFRESH_TOKEN_COOKIE,
    result.refreshToken,
    cookieOptions('/api/auth', result.refreshExpiresIn),
  );
  response.cookies.set(
    TENANT_COOKIE,
    result.user.tenantId,
    cookieOptions('/', result.expiresIn),
  );

  return response;
}
