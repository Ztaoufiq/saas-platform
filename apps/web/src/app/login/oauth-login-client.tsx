'use client';

import { useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { apiBaseUrl, apiUrl } from '@/lib/api-config';

const PING_TIMEOUT_MS = 4000;

const linkStyle = {
  display: 'inline-block',
  padding: '0.6rem 1.2rem',
  background: '#0a0a0a',
  color: '#fff',
  borderRadius: 6,
  textDecoration: 'none',
} as const;

const errorStyle = { color: '#b91c1c' } as const;

function diagnosticCommand(baseUrl: string): string {
  try {
    const url = new URL(baseUrl);
    const port = url.port || (url.protocol === 'https:' ? '443' : '80');
    return `nc -z ${url.hostname} ${port}`;
  } catch {
    return 'nc -z 127.0.0.1 3001';
  }
}

function apiUnavailableMessage(): string {
  const baseUrl = apiBaseUrl();
  return `API inaccessible : impossible de joindre l'API (${baseUrl}). Vérifiez que le backend NestJS est démarré (ex. ${diagnosticCommand(
    baseUrl,
  )}) puis réessayez.`;
}

export default function OAuthLoginClient() {
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pendingRef = useRef(false);

  async function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    if (pendingRef.current) return;
    pendingRef.current = true;
    setChecking(true);
    setError(null);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PING_TIMEOUT_MS);
    try {
      await fetch(apiUrl('/health'), { signal: controller.signal });
      window.location.assign(apiUrl('/auth/login'));
    } catch {
      setError(apiUnavailableMessage());
    } finally {
      clearTimeout(timer);
      pendingRef.current = false;
      setChecking(false);
    }
  }

  return (
    <div>
      <a
        href={apiUrl('/auth/login')}
        onClick={(event) => void handleClick(event)}
        style={{ ...linkStyle, opacity: checking ? 0.6 : 1 }}
        aria-disabled={checking}
      >
        {checking ? 'Connexion…' : 'Se connecter avec OAuth2'}
      </a>
      {error ? <p style={errorStyle}>{error}</p> : null}
    </div>
  );
}
