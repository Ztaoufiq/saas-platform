import { beforeEach, afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import LoginPage from '../page';

describe('LoginPage', () => {
  const originalEnv = process.env.NEXT_PUBLIC_API_URL;

  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_API_URL;
  });

  afterEach(() => {
    cleanup();
    if (originalEnv === undefined) {
      delete process.env.NEXT_PUBLIC_API_URL;
    } else {
      process.env.NEXT_PUBLIC_API_URL = originalEnv;
    }
  });

  it('links the OAuth login to apiUrl("/auth/login") by default', () => {
    render(<LoginPage />);
    const link = screen.getByRole('link', {
      name: 'Se connecter avec OAuth2',
    });
    expect(link.getAttribute('href')).toBe(
      'http://localhost:3001/api/v1/auth/login',
    );
  });

  it('uses NEXT_PUBLIC_API_URL when set', () => {
    process.env.NEXT_PUBLIC_API_URL = 'https://api.example.com/custom';
    render(<LoginPage />);
    const link = screen.getByRole('link', {
      name: 'Se connecter avec OAuth2',
    });
    expect(link.getAttribute('href')).toBe(
      'https://api.example.com/custom/auth/login',
    );
  });
});