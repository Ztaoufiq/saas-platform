export interface SafeWebhookUrlOptions {
  // Allows http: URLs (defaults to false outside production). https: is always
  // allowed.
  allowHttp?: boolean;
}

const LOOPBACK_HOSTNAMES = new Set(['localhost', 'ip6-localhost']);

function isPrivateNetworkIp(host: string): boolean {
  const parts = host.split('.').map((part) => Number(part));
  if (
    parts.length !== 4 ||
    parts.some((part) => Number.isNaN(part) || part < 0 || part > 255)
  ) {
    return false;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8 ("this network")
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local
  if (a === 172 && b !== undefined && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  return false;
}

function isBlockedHost(hostname: string): boolean {
  // URL.hostname keeps the brackets for IPv6 literals (e.g. "[::1]").
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (LOOPBACK_HOSTNAMES.has(host)) {
    return true;
  }
  if (host.endsWith('.localhost')) {
    return true;
  }

  if (isPrivateNetworkIp(host)) {
    return true;
  }

  // IPv6 loopback, unspecified and link-local/ULA ranges.
  if (host === '::1' || host === '0:0:0:0:0:0:0:1' || host === '::') {
    return true;
  }
  if (
    host.startsWith('fe80:') ||
    host.startsWith('fc') ||
    host.startsWith('fd')
  ) {
    return true;
  }

  return false;
}

/**
 * Guards the webhookUrl field against SSRF: only https (and http outside
 * production) is accepted, and loopback / link-local / private targets are
 * rejected. Must be enforced at creation time and re-checked before any
 * outbound trigger (defense in depth).
 */
export function isSafeWebhookUrl(
  value: string,
  options: SafeWebhookUrlOptions = {},
): boolean {
  const allowHttp = options.allowHttp ?? process.env.NODE_ENV !== 'production';

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }

  const isHttps = url.protocol === 'https:';
  const isHttpAllowed = url.protocol === 'http:' && allowHttp;
  if (!isHttps && !isHttpAllowed) {
    return false;
  }

  return !isBlockedHost(url.hostname);
}