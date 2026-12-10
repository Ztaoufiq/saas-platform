import {
  InvalidObjectStorageKeyError,
  InvalidObjectStorageRequestError,
} from '../errors/object-storage.errors';

const SAFE_SEGMENT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
// eslint-disable-next-line no-control-regex -- intentional: strip ASCII control chars from client-provided file names.
const CONTROL_CHARS_PATTERN = /[\x00-\x1f\x7f]/g;
const MAX_FILE_NAME_LENGTH = 255;
const DEFAULT_FILE_NAME = 'file';

export interface ObjectStorageScope {
  tenantId: string;
  projectId: string;
}

export function assertSafeObjectSegment(
  value: string,
  fieldName: string,
): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new InvalidObjectStorageKeyError(`${fieldName} is required`);
  }
  if (value.includes('..') || value.includes('/') || value.includes('\\')) {
    throw new InvalidObjectStorageKeyError(
      `${fieldName} contains forbidden path characters`,
    );
  }
  if (!SAFE_SEGMENT_PATTERN.test(value)) {
    throw new InvalidObjectStorageKeyError(`${fieldName} has an invalid format`);
  }
  return value;
}

export function objectKeyPrefix(scope: ObjectStorageScope): string {
  const tenantId = assertSafeObjectSegment(scope.tenantId, 'tenantId');
  const projectId = assertSafeObjectSegment(scope.projectId, 'projectId');
  return `tenants/${tenantId}/projects/${projectId}/`;
}

export function buildObjectKey(
  scope: ObjectStorageScope & { attachmentId: string },
): string {
  const prefix = objectKeyPrefix(scope);
  const attachmentId = assertSafeObjectSegment(
    scope.attachmentId,
    'attachmentId',
  );
  return `${prefix}${attachmentId}`;
}

export function assertObjectKeyInScope(
  key: string,
  scope: ObjectStorageScope,
): string {
  if (typeof key !== 'string' || key.length === 0) {
    throw new InvalidObjectStorageKeyError('key is required');
  }
  if (key.includes('..') || key.includes('\\') || key.includes('//')) {
    throw new InvalidObjectStorageKeyError('key contains forbidden path characters');
  }

  const prefix = objectKeyPrefix(scope);
  if (!key.startsWith(prefix)) {
    throw new InvalidObjectStorageKeyError('key is outside the allowed scope');
  }

  const remainder = key.slice(prefix.length);
  if (remainder.length === 0) {
    throw new InvalidObjectStorageKeyError('key must include an attachment id');
  }
  if (remainder.includes('/')) {
    throw new InvalidObjectStorageKeyError('key must not contain nested paths');
  }

  assertSafeObjectSegment(remainder, 'attachmentId');
  return key;
}

export function sanitizeObjectFileName(fileName: string): string {
  if (typeof fileName !== 'string') {
    throw new InvalidObjectStorageRequestError('fileName must be a string');
  }

  // Keep only the basename to prevent path traversal from client-provided names.
  const normalized = fileName.replace(/\\/g, '/');
  const segments = normalized.split('/');
  const baseName = segments[segments.length - 1] ?? '';
  const withoutControlChars = baseName.replace(CONTROL_CHARS_PATTERN, '');
  const trimmed = withoutControlChars.trim().replace(/\s+/g, ' ');
  const safe = trimmed.length > 0 ? trimmed : DEFAULT_FILE_NAME;
  return safe.slice(0, MAX_FILE_NAME_LENGTH);
}

export function isPresignedUrlExpired(
  url: string,
  now: Date = new Date(),
): boolean {
  const parsed = new URL(url);
  const amzDate = parsed.searchParams.get('X-Amz-Date');
  const expiresSeconds = parsed.searchParams.get('X-Amz-Expires');

  if (amzDate !== null && expiresSeconds !== null) {
    const issuedAt = parseAmzDate(amzDate);
    const ttlSeconds = Number(expiresSeconds);
    if (Number.isFinite(ttlSeconds)) {
      return now.getTime() >= issuedAt.getTime() + ttlSeconds * 1000;
    }
  }

  const expiresEpoch = parsed.searchParams.get('Expires');
  if (expiresEpoch !== null) {
    const epochSeconds = Number(expiresEpoch);
    if (Number.isFinite(epochSeconds)) {
      return now.getTime() >= epochSeconds * 1000;
    }
  }

  throw new InvalidObjectStorageRequestError(
    'presigned URL does not contain a supported expiration parameter',
  );
}

function parseAmzDate(value: string): Date {
  // Format: YYYYMMDDTHHMMSSZ
  const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(value);
  if (!match) {
    throw new InvalidObjectStorageRequestError('invalid X-Amz-Date format');
  }
  const [, year, month, day, hour, minute, second] = match;
  return new Date(
    Date.UTC(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour),
      Number(minute),
      Number(second),
    ),
  );
}
