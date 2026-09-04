import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { apiBaseUrl, apiUrl } from '../api-config';

describe('api-config', () => {
  const originalEnv = process.env.NEXT_PUBLIC_API_URL;

  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_API_URL;
  });

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.NEXT_PUBLIC_API_URL;
    } else {
      process.env.NEXT_PUBLIC_API_URL = originalEnv;
    }
  });

  it('falls back to default API prefix/version from @saas/shared', () => {
    expect(apiBaseUrl()).toBe('http://localhost:3001/api/v1');
  });

  it('uses NEXT_PUBLIC_API_URL when set', () => {
    process.env.NEXT_PUBLIC_API_URL = 'https://api.example.com/custom';
    expect(apiBaseUrl()).toBe('https://api.example.com/custom');
  });

  it('falls back to the default base URL when NEXT_PUBLIC_API_URL is empty string', () => {
    process.env.NEXT_PUBLIC_API_URL = '';
    expect(apiBaseUrl()).toBe('http://localhost:3001/api/v1');
    expect(apiUrl('/auth/login')).toBe('http://localhost:3001/api/v1/auth/login');
  });

  it('builds a full URL with apiUrl', () => {
    process.env.NEXT_PUBLIC_API_URL = 'http://api.test/api/v1';
    expect(apiUrl('/users/me')).toBe('http://api.test/api/v1/users/me');
  });

  it('does not duplicate the trailing slash when apiUrl is called', () => {
    process.env.NEXT_PUBLIC_API_URL = 'http://api.test/api/v1/';
    expect(apiUrl('/users/me')).toBe('http://api.test/api/v1/users/me');
  });

  it('adds a leading slash to the path when missing', () => {
    process.env.NEXT_PUBLIC_API_URL = 'http://api.test/api/v1';
    expect(apiUrl('users/me')).toBe('http://api.test/api/v1/users/me');
  });
});
