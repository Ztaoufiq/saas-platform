import type { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { S3ObjectStorage } from './s3-object-storage';
import { MAX_OBJECT_SIZE_BYTES } from '../../core/application/ports/object-storage';
import {
  InvalidObjectStorageKeyError,
  InvalidObjectStorageRequestError,
} from '../../core/errors/object-storage.errors';
import { AwsClientConfigurationError, AwsServiceError } from '../aws/aws-errors';

jest.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: jest.fn(),
}));

describe('S3ObjectStorage', () => {
  const getSignedUrlMock = getSignedUrl as jest.MockedFunction<typeof getSignedUrl>;

  const config = {
    get: jest.fn((key: string) => {
      if (key === 'aws.s3.bucket') return 'test-bucket';
      return undefined;
    }),
  } as unknown as ConfigService;

  const makeS3 = () => ({ send: jest.fn() }) as unknown as S3Client;

  beforeEach(() => {
    jest.clearAllMocks();
    (config.get as jest.Mock).mockImplementation((key: string) => {
      if (key === 'aws.s3.bucket') return 'test-bucket';
      return undefined;
    });
  });

  const scope = {
    tenantId: 'tenant-a',
    projectId: 'project-a',
  };

  const VALID_CHECKSUM = 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=';

  it('puts object with SSE, metadata, checksum and content length', async () => {
    const s3 = makeS3();
    (s3.send as jest.Mock).mockResolvedValue({});
    const storage = new S3ObjectStorage(s3, config);
    const body = new Uint8Array([1, 2, 3, 4]);

    const result = await storage.put({
      ...scope,
      attachmentId: 'att-1',
      body,
      contentType: 'application/pdf',
      contentLength: body.byteLength,
      metadata: { owner: 'alice' },
      checksumSha256: VALID_CHECKSUM,
    });

    expect(result).toEqual({
      key: 'tenants/tenant-a/projects/project-a/att-1',
      bucket: 'test-bucket',
      contentLength: 4,
      contentType: 'application/pdf',
      checksumSha256: VALID_CHECKSUM,
    });

    expect(s3.send).toHaveBeenCalledTimes(1);
    const command = (s3.send as jest.Mock).mock.calls[0][0] as PutObjectCommand;
    expect(command).toBeInstanceOf(PutObjectCommand);
    expect(command.input).toMatchObject({
      Bucket: 'test-bucket',
      Key: 'tenants/tenant-a/projects/project-a/att-1',
      Body: body,
      ContentType: 'application/pdf',
      ContentLength: 4,
      Metadata: { owner: 'alice' },
      ChecksumSHA256: VALID_CHECKSUM,
      ServerSideEncryption: 'AES256',
    });
  });

  it('put falls back to application/octet-stream when contentType is empty or blank', async () => {
    const s3 = makeS3();
    (s3.send as jest.Mock).mockResolvedValue({});
    const storage = new S3ObjectStorage(s3, config);

    const fromEmpty = await storage.put({
      ...scope,
      attachmentId: 'att-1',
      body: new Uint8Array([1]),
      contentType: '',
      contentLength: 1,
    });
    const fromBlank = await storage.put({
      ...scope,
      attachmentId: 'att-2',
      body: new Uint8Array([2]),
      contentType: '   ',
      contentLength: 1,
    });

    expect(fromEmpty.contentType).toBe('application/octet-stream');
    expect(fromBlank.contentType).toBe('application/octet-stream');

    const commands = (s3.send as jest.Mock).mock.calls.map(
      (call) => call[0] as PutObjectCommand,
    );
    expect(commands[0]!.input.ContentType).toBe('application/octet-stream');
    expect(commands[1]!.input.ContentType).toBe('application/octet-stream');
    // Checksum is optional on put; when omitted the SDK input must not carry it.
    expect(commands[0]!.input.ChecksumSHA256).toBeUndefined();
    expect(commands[1]!.input.ChecksumSHA256).toBeUndefined();
  });

  it('put accepts an omitted checksum and omits it from the result', async () => {
    const s3 = makeS3();
    (s3.send as jest.Mock).mockResolvedValue({});
    const storage = new S3ObjectStorage(s3, config);
    const body = new Uint8Array([1, 2, 3]);

    const result = await storage.put({
      ...scope,
      attachmentId: 'att-1',
      body,
      contentType: 'text/plain',
      contentLength: body.byteLength,
    });

    expect(result).toEqual({
      key: 'tenants/tenant-a/projects/project-a/att-1',
      bucket: 'test-bucket',
      contentLength: 3,
      contentType: 'text/plain',
    });
    expect(result).not.toHaveProperty('checksumSha256');

    const command = (s3.send as jest.Mock).mock.calls[0][0] as PutObjectCommand;
    expect(command.input.ChecksumSHA256).toBeUndefined();
    expect(command.input.ServerSideEncryption).toBe('AES256');
  });

  it('rejects put when body exceeds max size', async () => {
    const s3 = makeS3();
    const storage = new S3ObjectStorage(s3, config);
    const body = new Uint8Array(MAX_OBJECT_SIZE_BYTES + 1);

    await expect(
      storage.put({
        ...scope,
        attachmentId: 'att-1',
        body,
        contentType: 'application/octet-stream',
        contentLength: body.byteLength,
      }),
    ).rejects.toBeInstanceOf(InvalidObjectStorageRequestError);

    expect(s3.send).not.toHaveBeenCalled();
  });

  it('rejects put when contentLength does not match body', async () => {
    const s3 = makeS3();
    const storage = new S3ObjectStorage(s3, config);

    await expect(
      storage.put({
        ...scope,
        attachmentId: 'att-1',
        body: new Uint8Array([1, 2, 3]),
        contentType: 'text/plain',
        contentLength: 10,
      }),
    ).rejects.toThrow('contentLength must match body byte length');

    expect(s3.send).not.toHaveBeenCalled();
  });

  it('returns null on get/head when object is missing', async () => {
    const s3 = makeS3();
    (s3.send as jest.Mock).mockRejectedValue({ name: 'NoSuchKey', $metadata: { httpStatusCode: 404 } });
    const storage = new S3ObjectStorage(s3, config);

    await expect(
      storage.get({ ...scope, key: 'tenants/tenant-a/projects/project-a/att-1' }),
    ).resolves.toBeNull();
    await expect(
      storage.head({ ...scope, key: 'tenants/tenant-a/projects/project-a/att-1' }),
    ).resolves.toBeNull();
  });

  it('delete is idempotent on missing object', async () => {
    const s3 = makeS3();
    (s3.send as jest.Mock).mockRejectedValue({ name: 'NotFound', $metadata: { httpStatusCode: 404 } });
    const storage = new S3ObjectStorage(s3, config);

    await expect(
      storage.delete({ ...scope, key: 'tenants/tenant-a/projects/project-a/att-1' }),
    ).resolves.toBeUndefined();

    const command = (s3.send as jest.Mock).mock.calls[0][0] as DeleteObjectCommand;
    expect(command).toBeInstanceOf(DeleteObjectCommand);
  });

  it('maps unexpected S3 errors', async () => {
    const s3 = makeS3();
    (s3.send as jest.Mock).mockRejectedValue(
      Object.assign(new Error('denied'), { name: 'AccessDenied', $metadata: { httpStatusCode: 403 } }),
    );
    const storage = new S3ObjectStorage(s3, config);

    await expect(
      storage.head({ ...scope, key: 'tenants/tenant-a/projects/project-a/att-1' }),
    ).rejects.toBeInstanceOf(AwsServiceError);
  });

  it('rejects when bucket config is missing', async () => {
    const s3 = makeS3();
    (config.get as jest.Mock).mockReturnValue('');
    const storage = new S3ObjectStorage(s3, config);

    await expect(
      storage.get({ ...scope, key: 'tenants/tenant-a/projects/project-a/att-1' }),
    ).rejects.toBeInstanceOf(AwsClientConfigurationError);
    expect(s3.send).not.toHaveBeenCalled();
  });

  it('presignPut generates a server key, signs PUT with TTL and required headers', async () => {
    const s3 = makeS3();
    getSignedUrlMock.mockResolvedValue(
      'https://s3.example.com/test-bucket/key?X-Amz-Date=20260101T000000Z&X-Amz-Expires=300&X-Amz-Signature=abc',
    );
    const storage = new S3ObjectStorage(s3, config);

    const result = await storage.presignPut({
      ...scope,
      attachmentId: 'attachment-1',
      fileName: '../../My Report.pdf',
      contentType: 'application/pdf',
      contentLength: 1234,
      checksumSha256: VALID_CHECKSUM,
      expiresInSeconds: 300,
    });

    expect(result.method).toBe('PUT');
    expect(result.key).toBe('tenants/tenant-a/projects/project-a/attachment-1');
    expect(result.fileName).toBe('My Report.pdf');
    expect(result.headers).toEqual({
      'Content-Type': 'application/pdf',
      'Content-Length': '1234',
      'x-amz-checksum-sha256': VALID_CHECKSUM,
      'x-amz-server-side-encryption': 'AES256',
    });
    expect(new Date(result.expiresAt).getTime()).toBeGreaterThan(Date.now());

    expect(getSignedUrlMock).toHaveBeenCalledTimes(1);
    const call = getSignedUrlMock.mock.calls[0];
    expect(call).toBeDefined();
    const [client, command, options] = call!;
    expect(client).toBe(s3);
    expect(command).toBeInstanceOf(PutObjectCommand);
    expect((command as PutObjectCommand).input).toMatchObject({
      Bucket: 'test-bucket',
      Key: result.key,
      ContentType: 'application/pdf',
      ContentLength: 1234,
      ChecksumSHA256: VALID_CHECKSUM,
      ServerSideEncryption: 'AES256',
    });
    expect(options).toEqual({
      expiresIn: 300,
      signableHeaders: new Set(['content-type', 'content-length']),
    });
  });

  it('rejects presignPut when TTL is invalid or too large', async () => {
    const s3 = makeS3();
    const storage = new S3ObjectStorage(s3, config);
    const input = {
      ...scope,
      attachmentId: 'attachment-1',
      fileName: 'f.pdf',
      contentType: 'application/pdf',
      contentLength: 10,
      checksumSha256: VALID_CHECKSUM,
    };

    await expect(storage.presignPut({ ...input, expiresInSeconds: 0 })).rejects.toThrow(
      'expiresInSeconds must be an integer between 1 and 300',
    );
    await expect(storage.presignPut({ ...input, expiresInSeconds: 301 })).rejects.toThrow(
      'expiresInSeconds must be an integer between 1 and 300',
    );
    await expect(storage.presignPut({ ...input, expiresInSeconds: -1 })).rejects.toThrow(
      InvalidObjectStorageRequestError,
    );

    expect(getSignedUrlMock).not.toHaveBeenCalled();
  });

  it('rejects presignPut without checksum', async () => {
    const s3 = makeS3();
    const storage = new S3ObjectStorage(s3, config);

    await expect(
      storage.presignPut({
        ...scope,
        attachmentId: 'attachment-1',
        fileName: 'f.pdf',
        contentType: 'application/pdf',
        contentLength: 10,
        checksumSha256: '',
      }),
    ).rejects.toThrow('checksumSha256 is required');

    expect(getSignedUrlMock).not.toHaveBeenCalled();
  });

  it('presignGet signs GET with TTL and validates scope', async () => {
    const s3 = makeS3();
    getSignedUrlMock.mockResolvedValue(
      'https://s3.example.com/test-bucket/key?X-Amz-Date=20260101T000000Z&X-Amz-Expires=60&X-Amz-Signature=abc',
    );
    const storage = new S3ObjectStorage(s3, config);

    const result = await storage.presignGet({
      ...scope,
      key: 'tenants/tenant-a/projects/project-a/att-1',
      expiresInSeconds: 60,
    });

    expect(result).toMatchObject({
      key: 'tenants/tenant-a/projects/project-a/att-1',
      method: 'GET',
      headers: {},
    });
    const call = getSignedUrlMock.mock.calls[0];
    expect(call).toBeDefined();
    const [, command, options] = call!;
    expect(command).toBeInstanceOf(GetObjectCommand);
    expect(options).toEqual({ expiresIn: 60 });
  });

  it('uses default TTL for presignPut and presignGet when omitted', async () => {
    const s3 = makeS3();
    getSignedUrlMock.mockResolvedValue('https://signed.example/key?X-Amz-Expires=300');
    const storage = new S3ObjectStorage(s3, config);

    await storage.presignPut({
      ...scope,
      attachmentId: 'attachment-1',
      fileName: 'f.pdf',
      contentType: 'application/pdf',
      contentLength: 10,
      checksumSha256: VALID_CHECKSUM,
    });
    await storage.presignGet({
      ...scope,
      key: 'tenants/tenant-a/projects/project-a/att-1',
    });

    expect(getSignedUrlMock).toHaveBeenNthCalledWith(
      1,
      s3,
      expect.any(PutObjectCommand),
      { expiresIn: 300, signableHeaders: new Set(['content-type', 'content-length']) },
    );
    expect(getSignedUrlMock).toHaveBeenNthCalledWith(
      2,
      s3,
      expect.any(GetObjectCommand),
      { expiresIn: 300 },
    );
  });

  it('get returns mapped object (body/contentType/metadata/etag/checksum/contentLength fallback)', async () => {
    const s3 = makeS3();
    (s3.send as jest.Mock).mockResolvedValue({
      Body: { transformToByteArray: async () => new Uint8Array([9, 8, 7]) },
      ContentType: 'image/png',
      Metadata: { owner: 'alice' },
      ETag: '"etag-1"',
      ChecksumSHA256: VALID_CHECKSUM,
      // ContentLength intentionally omitted -> fallback to body.byteLength
    });
    const storage = new S3ObjectStorage(s3, config);

    const result = await storage.get({
      ...scope,
      key: 'tenants/tenant-a/projects/project-a/att-1',
    });

    expect(result).toEqual({
      key: 'tenants/tenant-a/projects/project-a/att-1',
      bucket: 'test-bucket',
      body: new Uint8Array([9, 8, 7]),
      contentType: 'image/png',
      contentLength: 3,
      metadata: { owner: 'alice' },
      etag: '"etag-1"',
      checksumSha256: VALID_CHECKSUM,
    });
    expect((s3.send as jest.Mock).mock.calls[0][0]).toBeInstanceOf(GetObjectCommand);
  });

  it('get maps missing body to empty Uint8Array', async () => {
    const s3 = makeS3();
    (s3.send as jest.Mock).mockResolvedValue({ ContentLength: 0 });
    const storage = new S3ObjectStorage(s3, config);

    const result = await storage.get({
      ...scope,
      key: 'tenants/tenant-a/projects/project-a/att-1',
    });

    expect(result?.body).toEqual(new Uint8Array());
    expect(result?.contentLength).toBe(0);
    expect(result?.metadata).toEqual({});
  });

  it('head returns mapped metadata', async () => {
    const s3 = makeS3();
    (s3.send as jest.Mock).mockResolvedValue({
      ContentType: 'application/pdf',
      ContentLength: 42,
      Metadata: { k: 'v' },
      ETag: '"e"',
      ChecksumSHA256: VALID_CHECKSUM,
    });
    const storage = new S3ObjectStorage(s3, config);

    const result = await storage.head({
      ...scope,
      key: 'tenants/tenant-a/projects/project-a/att-1',
    });

    expect(result).toEqual({
      key: 'tenants/tenant-a/projects/project-a/att-1',
      bucket: 'test-bucket',
      contentType: 'application/pdf',
      contentLength: 42,
      metadata: { k: 'v' },
      etag: '"e"',
      checksumSha256: VALID_CHECKSUM,
    });
  });

  it('delete succeeds when object exists', async () => {
    const s3 = makeS3();
    (s3.send as jest.Mock).mockResolvedValue({});
    const storage = new S3ObjectStorage(s3, config);

    await expect(
      storage.delete({ ...scope, key: 'tenants/tenant-a/projects/project-a/att-1' }),
    ).resolves.toBeUndefined();

    const command = (s3.send as jest.Mock).mock.calls[0][0] as DeleteObjectCommand;
    expect(command).toBeInstanceOf(DeleteObjectCommand);
    expect(command.input).toMatchObject({
      Bucket: 'test-bucket',
      Key: 'tenants/tenant-a/projects/project-a/att-1',
    });
  });

  it('rejects put when contentLength is not an integer or negative', async () => {
    const s3 = makeS3();
    const storage = new S3ObjectStorage(s3, config);

    await expect(
      storage.put({
        ...scope,
        attachmentId: 'att-1',
        body: new Uint8Array([1]),
        contentType: 'text/plain',
        contentLength: -1,
      }),
    ).rejects.toThrow('contentLength must be a non-negative integer');

    await expect(
      storage.put({
        ...scope,
        attachmentId: 'att-1',
        body: new Uint8Array([1]),
        contentType: 'text/plain',
        contentLength: 1.2,
      }),
    ).rejects.toThrow('contentLength must be a non-negative integer');

    expect(s3.send).not.toHaveBeenCalled();
  });

  it('rejects put when body is not a Uint8Array', async () => {
    const s3 = makeS3();
    const storage = new S3ObjectStorage(s3, config);

    await expect(
      storage.put({
        ...scope,
        attachmentId: 'att-1',
        body: 'not-bytes' as unknown as Uint8Array,
        contentType: 'text/plain',
        contentLength: 9,
      }),
    ).rejects.toThrow('body must be a Uint8Array');

    expect(s3.send).not.toHaveBeenCalled();
  });

  it('rejects put when metadata is invalid', async () => {
    const s3 = makeS3();
    const storage = new S3ObjectStorage(s3, config);

    await expect(
      storage.put({
        ...scope,
        attachmentId: 'att-1',
        body: new Uint8Array([1]),
        contentType: 'text/plain',
        contentLength: 1,
        metadata: { '': 'x' },
      }),
    ).rejects.toThrow('metadata keys must not be empty');

    await expect(
      storage.put({
        ...scope,
        attachmentId: 'att-1',
        body: new Uint8Array([1]),
        contentType: 'text/plain',
        contentLength: 1,
        metadata: { ok: 1 as unknown as string },
      }),
    ).rejects.toThrow('metadata values must be strings');

    expect(s3.send).not.toHaveBeenCalled();
  });

  it('rejects put when cumulative metadata size exceeds 2048 UTF-8 bytes', async () => {
    const s3 = makeS3();
    const storage = new S3ObjectStorage(s3, config);

    await expect(
      storage.put({
        ...scope,
        attachmentId: 'att-1',
        body: new Uint8Array([1]),
        contentType: 'text/plain',
        contentLength: 1,
        // 'é' is 2 bytes in UTF-8: 1024 chars = 2048 bytes, plus the key.
        metadata: { big: 'é'.repeat(1024) },
      }),
    ).rejects.toThrow('metadata must not exceed 2048 bytes in total');

    expect(s3.send).not.toHaveBeenCalled();
  });

  it('rejects put when metadata has too many entries', async () => {
    const s3 = makeS3();
    const storage = new S3ObjectStorage(s3, config);
    const metadata = Object.fromEntries(
      Array.from({ length: 51 }, (_, index) => [`k${index}`, 'v']),
    );

    await expect(
      storage.put({
        ...scope,
        attachmentId: 'att-1',
        body: new Uint8Array([1]),
        contentType: 'text/plain',
        contentLength: 1,
        metadata,
      }),
    ).rejects.toThrow('metadata must contain at most 50 entries');

    expect(s3.send).not.toHaveBeenCalled();
  });

  it('rejects put when checksum is empty or has invalid format', async () => {
    const s3 = makeS3();
    const storage = new S3ObjectStorage(s3, config);
    const base = {
      ...scope,
      attachmentId: 'att-1',
      body: new Uint8Array([1]),
      contentType: 'text/plain',
      contentLength: 1,
    };

    await expect(storage.put({ ...base, checksumSha256: '   ' })).rejects.toThrow(
      'checksumSha256 must not be empty',
    );
    await expect(storage.put({ ...base, checksumSha256: 'not-base64' })).rejects.toThrow(
      'checksumSha256 must be a base64-encoded SHA-256 digest (32 bytes)',
    );
    expect(s3.send).not.toHaveBeenCalled();
  });

  it('rejects put when checksum is a 31-byte digest padded with "=="', async () => {
    const s3 = makeS3();
    const storage = new S3ObjectStorage(s3, config);
    const checksum31Bytes = 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQ==';

    await expect(
      storage.put({
        ...scope,
        attachmentId: 'att-1',
        body: new Uint8Array([1]),
        contentType: 'text/plain',
        contentLength: 1,
        checksumSha256: checksum31Bytes,
      }),
    ).rejects.toThrow('checksumSha256 must be a base64-encoded SHA-256 digest (32 bytes)');

    expect(s3.send).not.toHaveBeenCalled();
  });

  it('rejects presignPut when checksum format is invalid', async () => {
    const s3 = makeS3();
    const storage = new S3ObjectStorage(s3, config);

    await expect(
      storage.presignPut({
        ...scope,
        attachmentId: 'attachment-1',
        fileName: 'f.pdf',
        contentType: 'application/pdf',
        contentLength: 10,
        checksumSha256: 'bad-checksum',
      }),
    ).rejects.toThrow('checksumSha256 must be a base64-encoded SHA-256 digest (32 bytes)');

    expect(getSignedUrlMock).not.toHaveBeenCalled();
  });

  it('rejects presignPut when contentType is empty or blank', async () => {
    const s3 = makeS3();
    const storage = new S3ObjectStorage(s3, config);

    await expect(
      storage.presignPut({
        ...scope,
        attachmentId: 'attachment-1',
        fileName: 'f.pdf',
        contentType: '',
        contentLength: 10,
        checksumSha256: VALID_CHECKSUM,
      }),
    ).rejects.toThrow('contentType is required');
    await expect(
      storage.presignPut({
        ...scope,
        attachmentId: 'attachment-1',
        fileName: 'f.pdf',
        contentType: '   ',
        contentLength: 10,
        checksumSha256: VALID_CHECKSUM,
      }),
    ).rejects.toThrow('contentType is required');

    expect(getSignedUrlMock).not.toHaveBeenCalled();
  });

  it('rejects presignPut when contentLength exceeds max or is invalid', async () => {
    const s3 = makeS3();
    const storage = new S3ObjectStorage(s3, config);

    await expect(
      storage.presignPut({
        ...scope,
        attachmentId: 'attachment-1',
        fileName: 'f.pdf',
        contentType: 'application/pdf',
        contentLength: MAX_OBJECT_SIZE_BYTES + 1,
        checksumSha256: VALID_CHECKSUM,
      }),
    ).rejects.toThrow(`contentLength exceeds maximum of ${MAX_OBJECT_SIZE_BYTES} bytes`);

    await expect(
      storage.presignPut({
        ...scope,
        attachmentId: 'attachment-1',
        fileName: 'f.pdf',
        contentType: 'application/pdf',
        contentLength: -1,
        checksumSha256: VALID_CHECKSUM,
      }),
    ).rejects.toThrow('contentLength must be a non-negative integer');

    expect(getSignedUrlMock).not.toHaveBeenCalled();
  });

  it('propagates InvalidObjectStorageRequestError (not AwsServiceError) when get body is too large', async () => {
    const s3 = makeS3();
    const tooLarge = new Uint8Array(MAX_OBJECT_SIZE_BYTES + 1);
    (s3.send as jest.Mock).mockResolvedValue({
      Body: { transformToByteArray: async () => tooLarge },
      ContentLength: tooLarge.byteLength,
    });
    const storage = new S3ObjectStorage(s3, config);

    const err = await storage
      .get({ ...scope, key: 'tenants/tenant-a/projects/project-a/att-1' })
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(InvalidObjectStorageRequestError);
    expect(err).not.toBeInstanceOf(AwsServiceError);
    expect((err as Error).message).toContain('exceeds maximum');
  });

  it('propagates InvalidObjectStorageRequestError (not AwsServiceError) when get body type is unsupported', async () => {
    const s3 = makeS3();
    (s3.send as jest.Mock).mockResolvedValue({ Body: 12345 });
    const storage = new S3ObjectStorage(s3, config);

    const err = await storage
      .get({ ...scope, key: 'tenants/tenant-a/projects/project-a/att-1' })
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(InvalidObjectStorageRequestError);
    expect(err).not.toBeInstanceOf(AwsServiceError);
    expect((err as Error).message).toContain('unsupported S3 response body type');
  });

  it('reads async-iterable body and enforces max size on stream', async () => {
    const s3 = makeS3();
    const stream = {
      async *[Symbol.asyncIterator]() {
        yield new Uint8Array([1, 2]);
        yield new Uint8Array([3]);
      },
    };
    (s3.send as jest.Mock).mockResolvedValue({ Body: stream });
    const storage = new S3ObjectStorage(s3, config);

    const result = await storage.get({
      ...scope,
      key: 'tenants/tenant-a/projects/project-a/att-1',
    });
    expect(result?.body).toEqual(new Uint8Array([1, 2, 3]));

    // oversized stream
    const s3b = makeS3();
    const bigChunk = new Uint8Array(MAX_OBJECT_SIZE_BYTES + 1);
    const bigStream = {
      async *[Symbol.asyncIterator]() {
        yield bigChunk;
      },
    };
    (s3b.send as jest.Mock).mockResolvedValue({ Body: bigStream });
    const storageB = new S3ObjectStorage(s3b, config);
    await expect(
      storageB.get({ ...scope, key: 'tenants/tenant-a/projects/project-a/att-1' }),
    ).rejects.toBeInstanceOf(InvalidObjectStorageRequestError);
  });

  describe('cross-tenant / cross-project isolation', () => {
    it('rejects get/head/delete/presignGet before any S3 call for another tenant key', async () => {
      const s3 = makeS3();
      getSignedUrlMock.mockResolvedValue('https://signed.example');
      const storage = new S3ObjectStorage(s3, config);

      const crossTenant = {
        tenantId: 'tenant-b',
        projectId: 'project-a',
        key: 'tenants/tenant-a/projects/project-a/att-1',
      };

      await expect(storage.get(crossTenant)).rejects.toBeInstanceOf(
        InvalidObjectStorageKeyError,
      );
      await expect(storage.head(crossTenant)).rejects.toBeInstanceOf(
        InvalidObjectStorageKeyError,
      );
      await expect(storage.delete(crossTenant)).rejects.toBeInstanceOf(
        InvalidObjectStorageKeyError,
      );
      await expect(storage.presignGet(crossTenant)).rejects.toBeInstanceOf(
        InvalidObjectStorageKeyError,
      );

      expect(s3.send).not.toHaveBeenCalled();
      expect(getSignedUrlMock).not.toHaveBeenCalled();
    });

    it('rejects get/head/delete/presignGet before any S3 call for another project key', async () => {
      const s3 = makeS3();
      getSignedUrlMock.mockResolvedValue('https://signed.example');
      const storage = new S3ObjectStorage(s3, config);

      const crossProject = {
        tenantId: 'tenant-a',
        projectId: 'project-b',
        key: 'tenants/tenant-a/projects/project-a/att-1',
      };

      await expect(storage.get(crossProject)).rejects.toBeInstanceOf(
        InvalidObjectStorageKeyError,
      );
      await expect(storage.head(crossProject)).rejects.toBeInstanceOf(
        InvalidObjectStorageKeyError,
      );
      await expect(storage.delete(crossProject)).rejects.toBeInstanceOf(
        InvalidObjectStorageKeyError,
      );
      await expect(storage.presignGet(crossProject)).rejects.toBeInstanceOf(
        InvalidObjectStorageKeyError,
      );

      expect(s3.send).not.toHaveBeenCalled();
      expect(getSignedUrlMock).not.toHaveBeenCalled();
    });
  });
});
