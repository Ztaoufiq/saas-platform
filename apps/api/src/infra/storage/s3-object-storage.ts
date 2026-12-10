import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DEFAULT_PRESIGN_TTL_SECONDS,
  MAX_OBJECT_SIZE_BYTES,
  MAX_PRESIGN_TTL_SECONDS,
  type ObjectStorage,
  type ObjectStorageHead,
  type ObjectStorageKeyScope,
  type ObjectStorageObject,
  type ObjectStoragePutInput,
  type ObjectStoragePutResult,
  type PresignGetInput,
  type PresignedDownload,
  type PresignedUpload,
  type PresignPutInput,
} from '../../core/application/ports/object-storage';
import {
  assertObjectKeyInScope,
  buildObjectKey,
  sanitizeObjectFileName,
} from '../../core/domain/object-storage-key';
import { InvalidObjectStorageRequestError } from '../../core/errors/object-storage.errors';
import { AwsClientConfigurationError, toAwsServiceError } from '../aws/aws-errors';
import { AWS_S3_CLIENT } from '../aws/aws.tokens';

const SSE_AES256 = 'AES256';
const DEFAULT_CONTENT_TYPE = 'application/octet-stream';
// A 32-byte SHA-256 digest encodes to exactly 44 chars ending with a single '='
// (a '==' suffix would denote a 31-byte digest).
const SHA256_BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4}){10}[A-Za-z0-9+/]{3}=$/;
const MAX_METADATA_ENTRIES = 50;
const MAX_METADATA_TOTAL_BYTES = 2048;

type S3ErrorLike = {
  name?: string;
  code?: string;
  $metadata?: { httpStatusCode?: number };
};

@Injectable()
export class S3ObjectStorage implements ObjectStorage {
  constructor(
    @Inject(AWS_S3_CLIENT) private readonly s3: S3Client,
    private readonly config: ConfigService,
  ) {}

  async put(input: ObjectStoragePutInput): Promise<ObjectStoragePutResult> {
    const bucket = this.getBucketOrThrow();
    const key = buildObjectKey({
      tenantId: input.tenantId,
      projectId: input.projectId,
      attachmentId: input.attachmentId,
    });
    const contentType = this.normalizeContentType(input.contentType);
    const body = this.normalizeBody(input.body);
    this.assertContentLength(input.contentLength, body.byteLength);
    this.assertBodySize(body.byteLength);
    const checksumSha256 = this.normalizeChecksum(input.checksumSha256);
    const metadata = this.normalizeMetadata(input.metadata);

    try {
      await this.s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
          ContentLength: body.byteLength,
          Metadata: metadata,
          ChecksumSHA256: checksumSha256,
          ServerSideEncryption: SSE_AES256,
        }),
      );
    } catch (error) {
      throw toAwsServiceError('s3', error);
    }

    return {
      key,
      bucket,
      contentLength: body.byteLength,
      contentType,
      ...(checksumSha256 ? { checksumSha256 } : {}),
    };
  }

  async get(input: ObjectStorageKeyScope): Promise<ObjectStorageObject | null> {
    const bucket = this.getBucketOrThrow();
    const key = assertObjectKeyInScope(input.key, input);

    let response;
    try {
      response = await this.s3.send(
        new GetObjectCommand({
          Bucket: bucket,
          Key: key,
        }),
      );
    } catch (error) {
      if (this.isNotFound(error)) {
        return null;
      }
      throw toAwsServiceError('s3', error);
    }

    // readBody validates/limits the payload; let its DomainError propagate.
    const body = await this.readBody(response.Body);
    return {
      key,
      bucket,
      body,
      contentType: response.ContentType,
      contentLength: response.ContentLength ?? body.byteLength,
      metadata: response.Metadata ?? {},
      etag: response.ETag,
      checksumSha256: response.ChecksumSHA256,
    };
  }

  async delete(input: ObjectStorageKeyScope): Promise<void> {
    const bucket = this.getBucketOrThrow();
    const key = assertObjectKeyInScope(input.key, input);

    try {
      await this.s3.send(
        new DeleteObjectCommand({
          Bucket: bucket,
          Key: key,
        }),
      );
    } catch (error) {
      if (this.isNotFound(error)) {
        return;
      }
      throw toAwsServiceError('s3', error);
    }
  }

  async head(input: ObjectStorageKeyScope): Promise<ObjectStorageHead | null> {
    const bucket = this.getBucketOrThrow();
    const key = assertObjectKeyInScope(input.key, input);

    try {
      const response = await this.s3.send(
        new HeadObjectCommand({
          Bucket: bucket,
          Key: key,
        }),
      );
      return {
        key,
        bucket,
        contentType: response.ContentType,
        contentLength: response.ContentLength ?? 0,
        metadata: response.Metadata ?? {},
        etag: response.ETag,
        checksumSha256: response.ChecksumSHA256,
      };
    } catch (error) {
      if (this.isNotFound(error)) {
        return null;
      }
      throw toAwsServiceError('s3', error);
    }
  }

  async presignPut(input: PresignPutInput): Promise<PresignedUpload> {
    const bucket = this.getBucketOrThrow();
    // The attachmentId is server-owned (generated by the use case); the client
    // never supplies it. The key is still rebuilt here from the trusted scope.
    const key = buildObjectKey({
      tenantId: input.tenantId,
      projectId: input.projectId,
      attachmentId: input.attachmentId,
    });
    const contentType = this.requireContentType(input.contentType);
    const contentLength = this.normalizeContentLength(input.contentLength);
    this.assertBodySize(contentLength);
    const checksumSha256 = this.requireChecksum(input.checksumSha256);
    const fileName = sanitizeObjectFileName(input.fileName);
    const expiresInSeconds = this.normalizeExpiresInSeconds(
      input.expiresInSeconds,
    );
    const expiresAt = new Date(Date.now() + expiresInSeconds * 1000).toISOString();

    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      ContentType: contentType,
      ContentLength: contentLength,
      ChecksumSHA256: checksumSha256,
      ServerSideEncryption: SSE_AES256,
    });

    let url: string;
    try {
      url = await getSignedUrl(this.s3, command, {
        expiresIn: expiresInSeconds,
        // content-type and content-length are in the SDK's unsignableHeaders by
        // default; force-sign them so the browser cannot swap them on upload.
        signableHeaders: new Set(['content-type', 'content-length']),
      });
    } catch (error) {
      throw toAwsServiceError('s3', error);
    }

    return {
      key,
      url,
      method: 'PUT',
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(contentLength),
        'x-amz-checksum-sha256': checksumSha256,
        'x-amz-server-side-encryption': SSE_AES256,
      },
      expiresAt,
      fileName,
    };
  }

  async presignGet(input: PresignGetInput): Promise<PresignedDownload> {
    const bucket = this.getBucketOrThrow();
    const key = assertObjectKeyInScope(input.key, input);
    const expiresInSeconds = this.normalizeExpiresInSeconds(
      input.expiresInSeconds,
    );
    const expiresAt = new Date(Date.now() + expiresInSeconds * 1000).toISOString();

    const command = new GetObjectCommand({
      Bucket: bucket,
      Key: key,
    });

    let url: string;
    try {
      url = await getSignedUrl(this.s3, command, { expiresIn: expiresInSeconds });
    } catch (error) {
      throw toAwsServiceError('s3', error);
    }

    return {
      key,
      url,
      method: 'GET',
      headers: {},
      expiresAt,
    };
  }

  private getBucketOrThrow(): string {
    const bucket = this.config.get<string>('aws.s3.bucket')?.trim() ?? '';
    if (bucket.length === 0) {
      throw new AwsClientConfigurationError(
        'AWS_S3_BUCKET is required for object storage operations',
      );
    }
    return bucket;
  }

  private normalizeContentType(contentType: string): string {
    if (typeof contentType !== 'string' || contentType.trim().length === 0) {
      return DEFAULT_CONTENT_TYPE;
    }
    return contentType.trim();
  }

  private requireContentType(contentType: string): string {
    if (typeof contentType !== 'string' || contentType.trim().length === 0) {
      throw new InvalidObjectStorageRequestError('contentType is required');
    }
    return contentType.trim();
  }

  private normalizeBody(body: Uint8Array): Uint8Array {
    if (!(body instanceof Uint8Array)) {
      throw new InvalidObjectStorageRequestError('body must be a Uint8Array');
    }
    return body;
  }

  private assertBodySize(size: number): void {
    if (size > MAX_OBJECT_SIZE_BYTES) {
      throw new InvalidObjectStorageRequestError(
        `contentLength exceeds maximum of ${MAX_OBJECT_SIZE_BYTES} bytes`,
      );
    }
  }

  private assertContentLength(contentLength: number, actual: number): void {
    const normalized = this.normalizeContentLength(contentLength);
    if (normalized !== actual) {
      throw new InvalidObjectStorageRequestError(
        'contentLength must match body byte length',
      );
    }
  }

  private normalizeContentLength(contentLength: number): number {
    if (!Number.isInteger(contentLength) || contentLength < 0) {
      throw new InvalidObjectStorageRequestError(
        'contentLength must be a non-negative integer',
      );
    }
    return contentLength;
  }

  private normalizeChecksum(checksumSha256?: string): string | undefined {
    if (checksumSha256 === undefined) {
      return undefined;
    }
    const trimmed = checksumSha256.trim();
    if (trimmed.length === 0) {
      throw new InvalidObjectStorageRequestError('checksumSha256 must not be empty');
    }
    this.assertChecksumFormat(trimmed);
    return trimmed;
  }

  private requireChecksum(checksumSha256: string): string {
    if (typeof checksumSha256 !== 'string' || checksumSha256.trim().length === 0) {
      throw new InvalidObjectStorageRequestError('checksumSha256 is required');
    }
    const trimmed = checksumSha256.trim();
    this.assertChecksumFormat(trimmed);
    return trimmed;
  }

  private assertChecksumFormat(checksumSha256: string): void {
    if (!SHA256_BASE64_PATTERN.test(checksumSha256)) {
      throw new InvalidObjectStorageRequestError(
        'checksumSha256 must be a base64-encoded SHA-256 digest (32 bytes)',
      );
    }
  }

  private normalizeMetadata(
    metadata?: Record<string, string>,
  ): Record<string, string> | undefined {
    if (metadata === undefined) {
      return undefined;
    }
    const entries = Object.entries(metadata);
    if (entries.length === 0) {
      return undefined;
    }
    if (entries.length > MAX_METADATA_ENTRIES) {
      throw new InvalidObjectStorageRequestError(
        `metadata must contain at most ${MAX_METADATA_ENTRIES} entries`,
      );
    }
    const normalized: Record<string, string> = {};
    let totalBytes = 0;
    for (const [key, value] of entries) {
      if (typeof key !== 'string' || key.trim().length === 0) {
        throw new InvalidObjectStorageRequestError('metadata keys must not be empty');
      }
      if (typeof value !== 'string') {
        throw new InvalidObjectStorageRequestError('metadata values must be strings');
      }
      totalBytes += Buffer.byteLength(key, 'utf8') + Buffer.byteLength(value, 'utf8');
      if (totalBytes > MAX_METADATA_TOTAL_BYTES) {
        throw new InvalidObjectStorageRequestError(
          `metadata must not exceed ${MAX_METADATA_TOTAL_BYTES} bytes in total`,
        );
      }
      normalized[key] = value;
    }
    return normalized;
  }

  private normalizeExpiresInSeconds(value: number | undefined): number {
    const ttl = value ?? DEFAULT_PRESIGN_TTL_SECONDS;
    if (!Number.isInteger(ttl) || ttl <= 0 || ttl > MAX_PRESIGN_TTL_SECONDS) {
      throw new InvalidObjectStorageRequestError(
        `expiresInSeconds must be an integer between 1 and ${MAX_PRESIGN_TTL_SECONDS}`,
      );
    }
    return ttl;
  }

  private async readBody(body: unknown): Promise<Uint8Array> {
    if (body === undefined || body === null) {
      return new Uint8Array();
    }
    if (body instanceof Uint8Array) {
      this.assertBodySize(body.byteLength);
      return body;
    }
    if (typeof body === 'string') {
      const bytes = new TextEncoder().encode(body);
      this.assertBodySize(bytes.byteLength);
      return bytes;
    }
    if (typeof (body as { transformToByteArray?: unknown }).transformToByteArray === 'function') {
      const bytes = await (body as { transformToByteArray: () => Promise<Uint8Array> }).transformToByteArray();
      const normalized = new Uint8Array(bytes);
      this.assertBodySize(normalized.byteLength);
      return normalized;
    }
    if (typeof (body as AsyncIterable<unknown>)[Symbol.asyncIterator] === 'function') {
      const chunks: Uint8Array[] = [];
      let total = 0;
      for await (const chunk of body as AsyncIterable<unknown>) {
        const bytes = this.asUint8Array(chunk);
        total += bytes.byteLength;
        if (total > MAX_OBJECT_SIZE_BYTES) {
          throw new InvalidObjectStorageRequestError(
            `object body exceeds maximum of ${MAX_OBJECT_SIZE_BYTES} bytes`,
          );
        }
        chunks.push(bytes);
      }
      const result = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        result.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return result;
    }

    throw new InvalidObjectStorageRequestError('unsupported S3 response body type');
  }

  private asUint8Array(value: unknown): Uint8Array {
    if (value instanceof Uint8Array) {
      return value;
    }
    if (typeof value === 'string') {
      return new TextEncoder().encode(value);
    }
    if (ArrayBuffer.isView(value)) {
      return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    }
    throw new InvalidObjectStorageRequestError('unsupported S3 body chunk type');
  }

  private isNotFound(error: unknown): boolean {
    if (!error || typeof error !== 'object') {
      return false;
    }
    const e = error as S3ErrorLike;
    const status = e.$metadata?.httpStatusCode;
    if (status === 404) {
      return true;
    }
    const name = e.name ?? e.code;
    return name === 'NotFound' || name === 'NoSuchKey';
  }
}
