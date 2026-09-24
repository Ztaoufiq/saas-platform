import { API_PREFIX, API_VERSION } from '@saas/shared';

const BASE_URL_FALLBACK = `http://localhost:3001${API_PREFIX}/${API_VERSION}`;

const SEARCH_BASE_URL_FALLBACK = `http://localhost:3002${API_PREFIX}/${API_VERSION}`;

export function apiBaseUrl(): string {
  const envUrl = process.env.NEXT_PUBLIC_API_URL;
  return envUrl && envUrl.length > 0 ? envUrl : BASE_URL_FALLBACK;
}

export function apiUrl(path: string): string {
  const base = apiBaseUrl().replace(/\/$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}

export function searchBaseUrl(): string {
  const envUrl = process.env.SEARCH_SERVICE_URL;
  return envUrl && envUrl.length > 0 ? envUrl : SEARCH_BASE_URL_FALLBACK;
}

export function searchUrl(path: string): string {
  const base = searchBaseUrl().replace(/\/$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}
