export class InvalidAccessTokenPayloadError extends Error {
  constructor(message = 'Access token payload is missing required claims') {
    super(message);
    this.name = 'InvalidAccessTokenPayloadError';
  }
}

export class TenantMismatchError extends Error {
  constructor(message = 'User does not belong to the request tenant') {
    super(message);
    this.name = 'TenantMismatchError';
  }
}
