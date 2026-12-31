import { SecretScanner, isRealSecretValue } from '../src/infrastructure/security/secret-scanner.js';

describe('SecretScanner', () => {
  const scanner = new SecretScanner();
  const assemble = (...parts: readonly string[]): string => parts.join('');

  it.each([
    ['github-classic-pat', 'token = ghp_1234567890abcdefghijklmnopqrstuvwxyz'],
    [
      'github-fine-grained-pat',
      'token = github_pat_11ABCDEFG0123456789_abcdefghijklmnopqrstuvwxyz',
    ],
    ['openai-secret-key', 'api_key = sk-abcdefghijklmnopqrstuvwxyz1234567890'],
    [
      'stripe-live-secret-key',
      `key = ${assemble('sk_live_', '51ABCDEFGHIJKLMNOPQRSTUVWXYZ')}`,
    ],
    ['stripe-webhook-secret', 'webhook = whsec_abcdefghijklmnopqrstuvwxyz123456'],
    ['aws-access-key-id', `access_key = ${assemble('AKIA', 'IOSFODNN7REALVAL')}`],
    ['pem-private-key', '-----BEGIN RSA PRIVATE KEY-----'],
    [
      'assignment:AWS_SECRET_ACCESS_KEY',
      `AWS_SECRET_ACCESS_KEY=${assemble('wJalrXUtnFEMI', '/K7MDENG/', 'bPxRfiCYaBcDeF9876')}`,
    ],
    [
      'assignment:JWT_SECRET',
      `JWT_SECRET=${assemble('9f8c7d6e5b4a3210', 'fedcba9876543210', 'aaBBccDD')}`,
    ],
  ])('detects real secret category %s', (rule, content) => {
    const findings = scanner.scan('.opencode/docs/example.md', content);
    expect(findings.some((finding) => finding.rule === rule)).toBe(true);
    expect(findings.every((entry) => entry.rule.length > 0)).toBe(true);
  });

  it.each([
    ['placeholder token', '`ghp_...` or `github_pat_...`'],
    ['placeholder stripe test key', 'Use sk_test_... in local development'],
    ['angle bracket placeholder', 'JWT_SECRET=<your-jwt-secret-here>'],
    ['change-me placeholder', 'JWT_SECRET=change-me-in-production'],
    ['example placeholder', 'AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY'],
    [
      'canonical AWS documentation example',
      'Example: AWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE and secret wJalrXUtnFEMI/K7MDENG/EXAMPLEKEY',
    ],
    ['documented variable name without value', '`AWS_SECRET_ACCESS_KEY` must be set via Secrets Manager; unset in dev'],
    ['technical identifier class', 'TenantGuard enforces isolation'],
    ['technical identifier error code', 'PROJECT.CONFLICT maps PostgreSQL 23505'],
    ['technical identifier header', 'The x-tenant-id header is validated'],
    ['redacted arrow', 'JWT_SECRET=replace_this_value --->'],
    ['dev default password', 'RAG_POSTGRES_PASSWORD=rag_local_dev'],
    ['short dev password', 'POSTGRES_PASSWORD=saas'],
  ])('does not flag %s', (_label, content) => {
    expect(scanner.scan('.opencode/docs/example.md', content)).toEqual([]);
  });

  it('returns line numbers stable and never includes raw secret in findings', () => {
    const content = [
      '# Docs',
      '',
      `JWT_SECRET=${assemble('9f8c7d6e5b4a3210', 'fedcba9876543210', 'aaBBccDD')}`,
    ].join('\n');
    const findings = scanner.scan('.opencode/docs/example.md', content);
    expect(findings).toEqual([
      {
        path: '.opencode/docs/example.md',
        line: 3,
        rule: 'assignment:JWT_SECRET',
      },
    ]);
  });

  it('rejects non-secret values in isRealSecretValue', () => {
    expect(isRealSecretValue('TenantGuard')).toBe(false);
    expect(isRealSecretValue('PROJECT.CONFLICT')).toBe(false);
    expect(isRealSecretValue('23505')).toBe(false);
    expect(isRealSecretValue('x-tenant-id')).toBe(false);
    expect(isRealSecretValue('rag_local_dev')).toBe(false);
    expect(
      isRealSecretValue(assemble('9f8c7d6e5b4a3210', 'fedcba9876543210', 'aaBBccDD')),
    ).toBe(true);
  });
});
