import { describe, it, expect } from 'vitest';
import { ACCESS_TOKEN_COOKIE, TENANT_COOKIE, REFRESH_TOKEN_COOKIE } from '../auth';

describe('auth constants', () => {
  it('defines access token cookie name', () => {
    expect(ACCESS_TOKEN_COOKIE).toBe('access_token');
  });

  it('defines tenant cookie name', () => {
    expect(TENANT_COOKIE).toBe('tenant_id');
  });

  it('defines refresh token cookie name', () => {
    expect(REFRESH_TOKEN_COOKIE).toBe('refresh_token');
  });
});
