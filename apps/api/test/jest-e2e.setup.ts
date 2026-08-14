// Jest setup for e2e tests — test-only values, never used in production.
process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret-e2e-0123456789abcdef';
process.env.NODE_ENV = 'test';
