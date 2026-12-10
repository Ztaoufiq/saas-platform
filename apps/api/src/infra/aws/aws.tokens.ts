/**
 * NestJS injection tokens for AWS SDK v3 clients.
 *
 * These live in infra/ (not in core/application/ports) because the SDK clients
 * are infrastructure details, not domain ports. Future AWS adapters (S3 storage,
 * SES email sender) may inject these tokens to perform I/O.
 */

/** Injection token for an `S3Client` (@aws-sdk/client-s3). */
export const AWS_S3_CLIENT = Symbol('AWS_S3_CLIENT');

/**
 * Injection token for an `SESv2Client` (@aws-sdk/client-sesv2).
 *
 * Named `AWS_SES_CLIENT` (service-level) to keep the token stable even if the
 * underlying SDK client implementation evolves; the concrete class is SES v2.
 */
export const AWS_SES_CLIENT = Symbol('AWS_SES_CLIENT');
