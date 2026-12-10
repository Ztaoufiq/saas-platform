/**
 * AWS SDK adapter errors (framework-free).
 *
 * These normalize configuration and runtime failures from AWS SDK v3 clients so
 * infra adapters can react consistently (retry vs. fail-fast) without leaking
 * SDK-specific shapes into callers. No NestJS / AWS SDK imports.
 */

export class AwsClientConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AwsClientConfigurationError';
  }
}

export type AwsServiceName = 's3' | 'ses';

export interface AwsServiceErrorOptions {
  code?: string;
  retryable: boolean;
  cause?: unknown;
}

export class AwsServiceError extends Error {
  readonly service: AwsServiceName;
  readonly code: string | undefined;
  readonly retryable: boolean;
  override readonly cause: unknown;

  constructor(
    service: AwsServiceName,
    message: string,
    options: AwsServiceErrorOptions,
  ) {
    super(message);
    this.name = 'AwsServiceError';
    this.service = service;
    this.code = options.code;
    this.retryable = options.retryable;
    this.cause = options.cause;
  }
}

const RETRYABLE_ERROR_NAMES = new Set<string>([
  'ThrottlingException',
  'TooManyRequestsException',
  'SlowDown',
  'RequestTimeout',
  'RequestTimeoutException',
  'TimeoutError',
  'ServiceUnavailable',
  'ServiceUnavailableException',
  'InternalServiceError',
  'InternalError',
  'RequestThrottledException',
  'Throttling',
]);

const RETRYABLE_ERROR_CODES = new Set<string>([
  'ThrottlingException',
  'TooManyRequestsException',
  'SlowDown',
  'RequestTimeout',
  'TimeoutError',
  'ServiceUnavailable',
  'ECONNRESET',
  'ETIMEDOUT',
  'EPIPE',
  'EAI_AGAIN',
  'ENOTFOUND',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function readNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function extractStatusCode(error: Record<string, unknown>): number | undefined {
  const metadata = error['$metadata'];
  if (isRecord(metadata)) {
    const status = readNumber(metadata['httpStatusCode']);
    if (status !== undefined) {
      return status;
    }
  }
  return readNumber(error['$responseStatusCode']);
}

function extractCode(error: Record<string, unknown>): string | undefined {
  // AWS SDK v3 errors expose `name` (e.g. "NoSuchKey") and sometimes `code`.
  // Generic JS error names ("Error"/"TypeError") carry no diagnostic value and
  // would mask a real network/SDK code (e.g. ETIMEDOUT, ECONNRESET), so prefer
  // the code in that case.
  const name = readString(error['name']);
  const code = readString(error['code']) ?? readString(error['Code']);
  const informativeName =
    name !== undefined && name !== 'Error' && name !== 'TypeError'
      ? name
      : undefined;
  return informativeName ?? code ?? name;
}

function extractMessage(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) {
    return error.message;
  }
  if (isRecord(error)) {
    const message = readString(error['message']);
    if (message !== undefined) {
      return message;
    }
  }
  return String(error);
}

/**
 * Returns true when an AWS SDK error is safe to retry (transient).
 *
 * Retries on: HTTP 429, HTTP 5xx, and well-known throttling/timeout/network
 * error names/codes. Everything else (4xx auth/validation/not-found, unknown)
 * is considered non-retryable.
 */
export function isRetryableAwsError(error: unknown): boolean {
  if (!isRecord(error)) {
    return false;
  }

  const statusCode = extractStatusCode(error);
  if (statusCode !== undefined) {
    if (statusCode === 429 || statusCode >= 500) {
      return true;
    }
    if (statusCode >= 400 && statusCode < 500) {
      return false;
    }
  }

  const name = readString(error['name']);
  if (name !== undefined && RETRYABLE_ERROR_NAMES.has(name)) {
    return true;
  }

  const code = readString(error['code']) ?? readString(error['Code']);
  if (code !== undefined && RETRYABLE_ERROR_CODES.has(code)) {
    return true;
  }

  // Some Node/network errors surface as `errno` or nested `cause`.
  const errno = readString(error['errno']);
  if (errno !== undefined && RETRYABLE_ERROR_CODES.has(errno)) {
    return true;
  }

  const cause = error['cause'];
  if (isRecord(cause) && cause !== error) {
    const causeCode =
      readString(cause['code']) ?? readString(cause['errno']);
    if (causeCode !== undefined && RETRYABLE_ERROR_CODES.has(causeCode)) {
      return true;
    }
  }

  return false;
}

/**
 * Normalizes any thrown value into an `AwsServiceError`.
 *
 * Never copies secrets; only the service name, error code, retryability and a
 * readable message are exposed. The original error is preserved as `cause` for
 * diagnostics. Idempotent: returns an existing `AwsServiceError` as-is.
 */
export function toAwsServiceError(
  service: AwsServiceName,
  error: unknown,
): AwsServiceError {
  if (error instanceof AwsServiceError) {
    return error;
  }

  const record = isRecord(error) ? error : undefined;
  const code = record ? extractCode(record) : undefined;
  const retryable = isRetryableAwsError(error);
  const detail = extractMessage(error);
  const prefix = code ? `[${service}] ${code}` : `[${service}]`;
  const message = `${prefix}: ${detail}`;

  return new AwsServiceError(service, message, { code, retryable, cause: error });
}
