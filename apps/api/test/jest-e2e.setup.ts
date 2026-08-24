// Jest setup for e2e tests — test-only values, never used in production.
process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret-e2e-0123456789abcdef';
process.env.NODE_ENV = 'test';
// Never rate-limit e2e suites: THROTTLE_ENABLED=false empties the global
// throttlers array, so no route (including @Throttle overrides) can return 429.
process.env.THROTTLE_ENABLED = process.env.THROTTLE_ENABLED ?? 'false';
