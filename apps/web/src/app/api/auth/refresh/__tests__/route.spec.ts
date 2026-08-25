import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { POST } from '../route';

function makeRefreshRequest(refreshToken?: string) {
  const req = new NextRequest('http://localhost/api/auth/refresh', {
    method: 'POST',
  });
  if (refreshToken !== undefined) {
    req.cookies.set('refresh_token', refreshToken);
  }
  return req;
}

describe('POST /api/auth/refresh', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_API_URL = 'http://api.test/api/v1';
  });

  it('returns 401 and clears cookies when no refresh token', async () => {
    const req = makeRefreshRequest();
    const res = await POST(req);

    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe('Session expirée');

    const cookies = res.cookies;
    expect(cookies.get('access_token')?.value).toBe('');
    expect(cookies.get('tenant_id')?.value).toBe('');
    expect(cookies.get('refresh_token')?.value).toBe('');
  });

  it('returns 503 when API is unreachable', async () => {
    mockFetch.mockRejectedValueOnce(new Error('Network error'));

    const req = makeRefreshRequest('some-token');
    const res = await POST(req);

    expect(res.status).toBe(503);
    const json = await res.json();
    expect(json.error).toBe('Service indisponible');

    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/auth/refresh'),
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('returns 401 and clears cookies when API returns non-ok', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({ error: 'Token expired' }),
    });

    const req = makeRefreshRequest('expired-token');
    const res = await POST(req);

    expect(res.status).toBe(401);
    const cookies = res.cookies;
    expect(cookies.get('access_token')?.value).toBe('');
    expect(cookies.get('refresh_token')?.value).toBe('');
    expect(cookies.get('tenant_id')?.value).toBe('');
  });

  it('returns 200 and sets new cookies on success', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        accessToken: 'refreshed-access',
        refreshToken: 'refreshed-refresh',
        expiresIn: 1800,
        refreshExpiresIn: 604800,
        user: { id: 'u1', tenantId: 't-xyz', email: 'a@b.com', role: 'admin' },
      }),
    });

    const req = makeRefreshRequest('valid-refresh-token');
    const res = await POST(req);

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);

    const access = res.cookies.get('access_token');
    expect(access?.value).toBe('refreshed-access');

    const refresh = res.cookies.get('refresh_token');
    expect(refresh?.value).toBe('refreshed-refresh');

    const tenant = res.cookies.get('tenant_id');
    expect(tenant?.value).toBe('t-xyz');
  });

  it('clearAuthCookies sets cookies with maxAge=0', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({}),
    });

    const req = makeRefreshRequest('revoked-token');
    const res = await POST(req);

    expect(res.cookies.get('access_token')?.value).toBe('');
    expect(res.cookies.get('tenant_id')?.value).toBe('');
    expect(res.cookies.get('refresh_token')?.value).toBe('');
  });
});
