import {
  assertObjectKeyInScope,
  assertSafeObjectSegment,
  buildObjectKey,
  isPresignedUrlExpired,
  objectKeyPrefix,
  sanitizeObjectFileName,
} from './object-storage-key';
import {
  InvalidObjectStorageKeyError,
  InvalidObjectStorageRequestError,
} from '../errors/object-storage.errors';

describe('object-storage-key', () => {
  const scope = {
    tenantId: 'tenant-123',
    projectId: 'project-456',
  } as const;

  describe('assertSafeObjectSegment', () => {
    it('accepts safe ids', () => {
      expect(assertSafeObjectSegment('abc_DEF-123', 'tenantId')).toBe(
        'abc_DEF-123',
      );
    });

    it('rejects empty values', () => {
      expect(() => assertSafeObjectSegment('', 'tenantId')).toThrow(
        InvalidObjectStorageKeyError,
      );
    });

    it('rejects path traversal and separators', () => {
      expect(() => assertSafeObjectSegment('../x', 'tenantId')).toThrow(
        'tenantId contains forbidden path characters',
      );
      expect(() => assertSafeObjectSegment('a/b', 'tenantId')).toThrow(
        'tenantId contains forbidden path characters',
      );
      expect(() => assertSafeObjectSegment('a\\b', 'tenantId')).toThrow(
        'tenantId contains forbidden path characters',
      );
    });

    it('rejects invalid formats', () => {
      expect(() => assertSafeObjectSegment('-bad', 'tenantId')).toThrow(
        'tenantId has an invalid format',
      );
      expect(() => assertSafeObjectSegment('bad space', 'tenantId')).toThrow(
        'tenantId has an invalid format',
      );
    });
  });

  describe('objectKeyPrefix/buildObjectKey', () => {
    it('builds the exact tenant/project prefix', () => {
      expect(objectKeyPrefix(scope)).toBe('tenants/tenant-123/projects/project-456/');
    });

    it('builds the exact object key', () => {
      expect(
        buildObjectKey({
          ...scope,
          attachmentId: 'attachment-789',
        }),
      ).toBe('tenants/tenant-123/projects/project-456/attachment-789');
    });

    it('rejects unsafe scope ids', () => {
      expect(() =>
        objectKeyPrefix({ tenantId: '../evil', projectId: 'project-456' }),
      ).toThrow(InvalidObjectStorageKeyError);
      expect(() =>
        buildObjectKey({
          tenantId: 'tenant-123',
          projectId: 'project/456',
          attachmentId: 'a',
        }),
      ).toThrow(InvalidObjectStorageKeyError);
    });
  });

  describe('assertObjectKeyInScope', () => {
    const key = 'tenants/tenant-123/projects/project-456/attachment-789';

    it('accepts a key in scope', () => {
      expect(assertObjectKeyInScope(key, scope)).toBe(key);
    });

    it('rejects cross-tenant keys', () => {
      expect(() =>
        assertObjectKeyInScope(
          'tenants/tenant-other/projects/project-456/attachment-789',
          scope,
        ),
      ).toThrow('key is outside the allowed scope');
    });

    it('rejects cross-project keys', () => {
      expect(() =>
        assertObjectKeyInScope(
          'tenants/tenant-123/projects/project-other/attachment-789',
          scope,
        ),
      ).toThrow('key is outside the allowed scope');
    });

    it('rejects prefix-of-another-tenant bypass', () => {
      expect(() =>
        assertObjectKeyInScope(
          'tenants/tenant-123/projects/project-456-evil/attachment-789',
          scope,
        ),
      ).toThrow('key is outside the allowed scope');
    });

    it('rejects empty, traversal, backslash and nested paths', () => {
      expect(() => assertObjectKeyInScope('', scope)).toThrow(
        'key is required',
      );
      expect(() =>
        assertObjectKeyInScope(
          'tenants/tenant-123/projects/project-456/../attachment-789',
          scope,
        ),
      ).toThrow('key contains forbidden path characters');
      expect(() =>
        assertObjectKeyInScope(
          'tenants/tenant-123/projects/project-456/attachment\\789',
          scope,
        ),
      ).toThrow('key contains forbidden path characters');
      expect(() =>
        assertObjectKeyInScope(
          'tenants/tenant-123/projects/project-456/nested/attachment-789',
          scope,
        ),
      ).toThrow('key must not contain nested paths');
    });

    it('rejects missing attachment id', () => {
      expect(() =>
        assertObjectKeyInScope('tenants/tenant-123/projects/project-456/', scope),
      ).toThrow('key must include an attachment id');
    });
  });

  describe('sanitizeObjectFileName', () => {
    it('keeps a safe basename', () => {
      expect(sanitizeObjectFileName('report.pdf')).toBe('report.pdf');
    });

    it('strips path segments and control chars', () => {
      expect(sanitizeObjectFileName('../../evil\\name\u0000.txt')).toBe(
        'name.txt',
      );
    });

    it('bounds length and falls back when empty', () => {
      expect(sanitizeObjectFileName('   ')).toBe('file');
      const longName = 'a'.repeat(300);
      expect(sanitizeObjectFileName(longName)).toHaveLength(255);
    });

    it('rejects non-string names', () => {
      expect(() => sanitizeObjectFileName(123 as unknown as string)).toThrow(
        InvalidObjectStorageRequestError,
      );
    });
  });

  describe('isPresignedUrlExpired', () => {
    it('detects expired SigV4 URL from X-Amz-Date/X-Amz-Expires', () => {
      const url =
        'https://s3.example.com/bucket/key?X-Amz-Date=20260101T000000Z&X-Amz-Expires=300&X-Amz-Signature=abc';
      expect(isPresignedUrlExpired(url, new Date('2026-01-01T00:04:59Z'))).toBe(
        false,
      );
      expect(isPresignedUrlExpired(url, new Date('2026-01-01T00:05:00Z'))).toBe(
        true,
      );
    });

    it('rejects URLs without supported expiration params', () => {
      expect(() => isPresignedUrlExpired('https://example.com/nope')).toThrow(
        InvalidObjectStorageRequestError,
      );
    });
  });
});
