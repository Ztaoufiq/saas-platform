import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import OAuthLoginClient from '../oauth-login-client';

const LOGIN_URL = 'http://localhost:3001/api/v1/auth/login';
const HEALTH_URL = 'http://localhost:3001/api/v1/health';
const PING_TIMEOUT_MS = 4000;

describe('OAuthLoginClient', () => {
  const originalEnv = process.env.NEXT_PUBLIC_API_URL;
  const originalLocation = window.location;
  const assignMock = vi.fn();

  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_API_URL;
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: { ...originalLocation, assign: assignMock },
    });
    assignMock.mockClear();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: originalLocation,
    });
    if (originalEnv === undefined) {
      delete process.env.NEXT_PUBLIC_API_URL;
    } else {
      process.env.NEXT_PUBLIC_API_URL = originalEnv;
    }
  });

  it('redirects to the OAuth login URL when the API is reachable', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(null, { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(<OAuthLoginClient />);
    const link = screen.getByRole('link', {
      name: 'Se connecter avec OAuth2',
    });
    expect(link.getAttribute('href')).toBe(LOGIN_URL);

    fireEvent.click(link);

    await waitFor(() => expect(assignMock).toHaveBeenCalledWith(LOGIN_URL));
    expect(fetchMock).toHaveBeenCalledWith(
      HEALTH_URL,
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(screen.queryByText(/API inaccessible/)).toBeNull();
  });

  it('shows an error message when the API is unreachable and does not redirect', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);

    render(<OAuthLoginClient />);
    fireEvent.click(
      screen.getByRole('link', { name: 'Se connecter avec OAuth2' }),
    );

    expect(await screen.findByText(/API inaccessible/)).toBeDefined();
    expect(assignMock).not.toHaveBeenCalled();
  });

  it('shows an error message when the health check times out and does not redirect', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(<OAuthLoginClient />);
    fireEvent.click(
      screen.getByRole('link', { name: 'Se connecter avec OAuth2' }),
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(PING_TIMEOUT_MS);
    });
    await vi.runAllTimersAsync();

    expect(screen.getByText(/API inaccessible/)).toBeDefined();
    expect(assignMock).not.toHaveBeenCalled();
  });

  it('shows a pending state while checking and restores the label afterwards', async () => {
    let resolveFetch: (value: Response) => void = () => undefined;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(<OAuthLoginClient />);
    fireEvent.click(
      screen.getByRole('link', { name: 'Se connecter avec OAuth2' }),
    );

    const pendingLink = screen.getByRole('link', { name: 'Connexion…' });
    expect(pendingLink.getAttribute('aria-disabled')).toBe('true');
    expect(assignMock).not.toHaveBeenCalled();

    resolveFetch(new Response(null, { status: 200 }));

    await waitFor(() => expect(assignMock).toHaveBeenCalledWith(LOGIN_URL));
    expect(
      screen.getByRole('link', { name: 'Se connecter avec OAuth2' }),
    ).toBeDefined();
  });
});
