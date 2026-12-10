import {
  AwsClientConfigurationError,
  AwsServiceError,
  isRetryableAwsError,
  toAwsServiceError,
} from './aws-errors';

describe('AwsClientConfigurationError', () => {
  it('sets name and message', () => {
    const error = new AwsClientConfigurationError('bad config');

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('AwsClientConfigurationError');
    expect(error.message).toBe('bad config');
  });
});

describe('isRetryableAwsError', () => {
  it('returns true for HTTP 500', () => {
    expect(
      isRetryableAwsError({ $metadata: { httpStatusCode: 500 }, name: 'X' }),
    ).toBe(true);
  });

  it('returns true for HTTP 503', () => {
    expect(
      isRetryableAwsError({
        $metadata: { httpStatusCode: 503 },
        name: 'ServiceUnavailable',
      }),
    ).toBe(true);
  });

  it('returns true for HTTP 429', () => {
    expect(
      isRetryableAwsError({
        $metadata: { httpStatusCode: 429 },
        name: 'TooManyRequestsException',
      }),
    ).toBe(true);
  });

  it('returns true for known throttling/timeout names', () => {
    expect(isRetryableAwsError({ name: 'ThrottlingException' })).toBe(true);
    expect(isRetryableAwsError({ name: 'TooManyRequestsException' })).toBe(true);
    expect(isRetryableAwsError({ name: 'RequestTimeout' })).toBe(true);
    expect(isRetryableAwsError({ name: 'ServiceUnavailable' })).toBe(true);
  });

  it('returns true for known network error codes', () => {
    expect(isRetryableAwsError({ code: 'ECONNRESET' })).toBe(true);
    expect(isRetryableAwsError({ code: 'ETIMEDOUT' })).toBe(true);
    expect(isRetryableAwsError({ code: 'EPIPE' })).toBe(true);
  });

  it('returns true for network errors nested as cause code', () => {
    expect(isRetryableAwsError({ name: 'UnknownError', cause: { code: 'ECONNRESET' } })).toBe(
      true,
    );
  });

  it('returns false for HTTP 400', () => {
    expect(
      isRetryableAwsError({
        $metadata: { httpStatusCode: 400 },
        name: 'ValidationException',
      }),
    ).toBe(false);
  });

  it('returns false for HTTP 403', () => {
    expect(
      isRetryableAwsError({
        $metadata: { httpStatusCode: 403 },
        name: 'AccessDeniedException',
      }),
    ).toBe(false);
  });

  it('returns false for HTTP 404', () => {
    expect(
      isRetryableAwsError({
        $metadata: { httpStatusCode: 404 },
        name: 'NoSuchKey',
      }),
    ).toBe(false);
  });

  it('returns false for unknown errors', () => {
    expect(isRetryableAwsError(new Error('boom'))).toBe(false);
    expect(isRetryableAwsError({ name: 'SomeRandomError' })).toBe(false);
    expect(isRetryableAwsError('nope')).toBe(false);
    expect(isRetryableAwsError(null)).toBe(false);
  });
});

describe('toAwsServiceError', () => {
  it('maps an AWS SDK-like error with status code', () => {
    const source = Object.assign(new Error('Access denied'), {
      name: 'AccessDeniedException',
      $metadata: { httpStatusCode: 403 },
    });

    const result = toAwsServiceError('s3', source);

    expect(result).toBeInstanceOf(AwsServiceError);
    expect(result.name).toBe('AwsServiceError');
    expect(result.service).toBe('s3');
    expect(result.code).toBe('AccessDeniedException');
    expect(result.retryable).toBe(false);
    expect(result.cause).toBe(source);
    expect(result.message).toBe('[s3] AccessDeniedException: Access denied');
  });

  it('marks retryable errors from status code', () => {
    const source = Object.assign(new Error('slow down'), {
      name: 'SlowDown',
      $metadata: { httpStatusCode: 503 },
    });

    const result = toAwsServiceError('s3', source);

    expect(result.retryable).toBe(true);
    expect(result.code).toBe('SlowDown');
    expect(result.message).toContain('[s3] SlowDown');
  });

  it('extracts code when name is absent', () => {
    const source = { code: 'ECONNRESET', message: 'socket hang up' };

    const result = toAwsServiceError('ses', source);

    expect(result.service).toBe('ses');
    expect(result.code).toBe('ECONNRESET');
    expect(result.retryable).toBe(true);
    expect(result.message).toBe('[ses] ECONNRESET: socket hang up');
  });

  it('prefers a real network code over a generic Error name', () => {
    const source = Object.assign(new Error('connect ETIMEDOUT 1.2.3.4:443'), {
      code: 'ETIMEDOUT',
    });

    const result = toAwsServiceError('s3', source);

    expect(result.code).toBe('ETIMEDOUT');
    expect(result.retryable).toBe(true);
    expect(result.message).toBe('[s3] ETIMEDOUT: connect ETIMEDOUT 1.2.3.4:443');
    expect(result.cause).toBe(source);
  });

  it('prefers a real network code over a generic TypeError name', () => {
    const source = Object.assign(new TypeError('socket hang up'), {
      code: 'ECONNRESET',
    });

    const result = toAwsServiceError('ses', source);

    expect(result.code).toBe('ECONNRESET');
    expect(result.retryable).toBe(true);
    expect(result.message).toBe('[ses] ECONNRESET: socket hang up');
  });

  it('handles non-object errors without leaking secrets', () => {
    const result = toAwsServiceError('ses', 'plain failure');

    expect(result.code).toBeUndefined();
    expect(result.retryable).toBe(false);
    expect(result.message).toBe('[ses]: plain failure');
    expect(result.cause).toBe('plain failure');
  });

  it('returns an existing AwsServiceError unchanged (idempotent)', () => {
    const original = new AwsServiceError('s3', '[s3] X: fail', {
      code: 'X',
      retryable: false,
      cause: new Error('root'),
    });

    const result = toAwsServiceError('ses', original);

    expect(result).toBe(original);
    expect(result.service).toBe('s3');
  });
});
