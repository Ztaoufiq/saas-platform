import { S3Client } from '@aws-sdk/client-s3';
import type { ConfigService } from '@nestjs/config';
import { S3ObjectStorage } from './s3-object-storage';

describe('S3ObjectStorage presign (real signing, no presigner mock)', () => {
  const VALID_CHECKSUM = 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=';

  const config = {
    get: (key: string) => (key === 'aws.s3.bucket' ? 'test-bucket' : undefined),
  } as unknown as ConfigService;

  // Fake credentials; getSignedUrl signs locally (no network call).
  const s3 = new S3Client({
    region: 'us-east-1',
    credentials: { accessKeyId: 'AKIDTEST', secretAccessKey: 'SECRETTEST' },
    endpoint: 'https://s3.local.example',
    forcePathStyle: true,
  });

  const storage = new S3ObjectStorage(s3, config);
  const scope = { tenantId: 'tenant-a', projectId: 'project-a' };

  it('presignPut generates a real signed URL that constrains content-type and content-length (default TTL 300)', async () => {
    const result = await storage.presignPut({
      ...scope,
      attachmentId: 'attachment-1',
      fileName: 'report.pdf',
      contentType: 'application/pdf',
      contentLength: 1234,
      checksumSha256: VALID_CHECKSUM,
      // expiresInSeconds omitted -> default 300
    });

    expect(result.method).toBe('PUT');
    expect(result.key).toBe('tenants/tenant-a/projects/project-a/attachment-1');
    expect(result.headers['Content-Type']).toBe('application/pdf');
    expect(result.headers['Content-Length']).toBe('1234');

    const url = new URL(result.url);
    const params = url.searchParams;

    // Default TTL
    expect(params.get('X-Amz-Expires')).toBe('300');

    // Signed headers MUST include content-type and content-length so the
    // browser cannot swap them (S3 presigner treats them as unsignable by default).
    const signedHeaders = (params.get('X-Amz-SignedHeaders') ?? '').toLowerCase();
    expect(signedHeaders).toContain('content-type');
    expect(signedHeaders).toContain('content-length');
    expect(signedHeaders).toContain('host');

    // Security-sensitive headers we require the client to send are still exposed.
    expect(result.headers['x-amz-checksum-sha256']).toBe(VALID_CHECKSUM);
    expect(result.headers['x-amz-server-side-encryption']).toBe('AES256');

    // Sanity: the URL targets the expected bucket/key path (path-style).
    expect(url.pathname).toBe(`/test-bucket/${result.key}`);
  });

  it('presignGet generates a real signed GET URL with default TTL 300', async () => {
    const result = await storage.presignGet({
      ...scope,
      key: 'tenants/tenant-a/projects/project-a/att-1',
      // expiresInSeconds omitted -> default 300
    });

    expect(result.method).toBe('GET');
    const url = new URL(result.url);
    expect(url.searchParams.get('X-Amz-Expires')).toBe('300');
    const signedHeaders = (url.searchParams.get('X-Amz-SignedHeaders') ?? '').toLowerCase();
    expect(signedHeaders).toContain('host');
  });
});
