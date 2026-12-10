import type { ObjectStorageScope } from '../../domain/object-storage-key';

export const OBJECT_STORAGE = Symbol('OBJECT_STORAGE');

export const DEFAULT_PRESIGN_TTL_SECONDS = 300;
export const MAX_PRESIGN_TTL_SECONDS = 300;
export const MAX_OBJECT_SIZE_BYTES = 25 * 1024 * 1024;

export type { ObjectStorageScope };
export type ObjectStorageKeyScope = ObjectStorageScope & {
  key: string;
};

export interface ObjectStoragePutInput extends ObjectStorageScope {
  attachmentId: string;
  body: Uint8Array;
  contentType: string;
  contentLength: number;
  metadata?: Record<string, string>;
  checksumSha256?: string;
}

export interface ObjectStoragePutResult {
  key: string;
  bucket: string;
  contentLength: number;
  contentType: string;
  checksumSha256?: string;
}

export interface ObjectStorageObject {
  key: string;
  bucket: string;
  body: Uint8Array;
  contentType?: string;
  contentLength: number;
  metadata: Record<string, string>;
  etag?: string;
  checksumSha256?: string;
}

export interface ObjectStorageHead {
  key: string;
  bucket: string;
  contentType?: string;
  contentLength: number;
  metadata: Record<string, string>;
  etag?: string;
  checksumSha256?: string;
}

export interface PresignPutInput extends ObjectStorageScope {
  fileName: string;
  contentType: string;
  contentLength: number;
  checksumSha256: string;
  expiresInSeconds?: number;
}

export interface PresignedUpload {
  key: string;
  url: string;
  method: 'PUT';
  headers: Record<string, string>;
  expiresAt: string;
  fileName: string;
}

export interface PresignGetInput extends ObjectStorageKeyScope {
  expiresInSeconds?: number;
}

export interface PresignedDownload {
  key: string;
  url: string;
  method: 'GET';
  headers: Record<string, string>;
  expiresAt: string;
}

/**
 * Object storage port (framework-free).
 *
 * All operations are strictly scoped by `tenantId` + `projectId`.
 * Adapters must build/verify keys under
 * `tenants/<tenantId>/projects/<projectId>/...` and reject any out-of-scope key
 * BEFORE calling the provider (fail-closed, anti cross-tenant/project).
 *
 * Expected flow (DB not implemented here):
 * 1. Create an attachment in PENDING status (DB, future use case).
 * 2. Call `presignPut` to obtain a signed URL (short TTL); the key is
 *    generated server-side (`attachmentId` is server-owned, never client-provided).
 * 3. Browser uploads directly to S3 with PUT (bucket CORS planned in AWS-4b/13)
 *    or via a BFF; returned headers must be sent as-is (Content-Type,
 *    Content-Length, SHA-256 checksum, SSE AES256).
 * 4. Confirm upload with `head` (tenant/project/key) then mark the attachment
 *    ACTIVE in DB.
 * 5. Expired/orphan PENDING attachments must be cleaned up via `delete`
 *    (future job); `delete` is idempotent for a missing object.
 */
export interface ObjectStorage {
  /**
   * Server-side upload. An empty `contentType` falls back to
   * `application/octet-stream`.
   */
  put(input: ObjectStoragePutInput): Promise<ObjectStoragePutResult>;
  get(input: ObjectStorageKeyScope): Promise<ObjectStorageObject | null>;
  delete(input: ObjectStorageKeyScope): Promise<void>;
  head(input: ObjectStorageKeyScope): Promise<ObjectStorageHead | null>;
  /**
   * Presigned upload. Unlike `put`, `contentType` is required because the
   * signed request pins the Content-Type header (intentional asymmetry).
   */
  presignPut(input: PresignPutInput): Promise<PresignedUpload>;
  presignGet(input: PresignGetInput): Promise<PresignedDownload>;
}
