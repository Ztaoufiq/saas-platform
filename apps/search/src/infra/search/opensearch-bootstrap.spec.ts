import { execFileSync } from 'child_process';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const SCRIPT = resolve(
  __dirname,
  '../../../../../scripts/opensearch-bootstrap.sh',
);

describe('scripts/opensearch-bootstrap.sh', () => {
  const source = readFileSync(SCRIPT, 'utf8');

  it('is valid bash syntax', () => {
    expect(() => execFileSync('bash', ['-n', SCRIPT], { stdio: 'pipe' })).not.toThrow();
  });

  it('checks for curl and jq before using them', () => {
    expect(source).toContain('for cmd in curl jq; do');
    expect(source).toContain('command -v "$cmd"');
    expect(source).toContain('exit 1');
  });

  it('grants only least-privilege index actions', () => {
    expect(source).toContain('"cluster_permissions": []');
    expect(source).toContain('"tenant_permissions": []');
    expect(source).not.toContain('cluster:*');
    expect(source).not.toContain('indices:admin/delete');
    expect(source).toContain('indices:data/read/search');
    expect(source).toContain('indices:data/write/bulk');
  });

  it('fails loudly when a provisioning call fails', () => {
    expect(source).not.toContain('|| true');
    expect(source).toContain('failed to provision');
  });

  it('requires the endpoint and credentials through environment variables', () => {
    for (const name of [
      'OPENSEARCH_ENDPOINT',
      'OPENSEARCH_MASTER_USER',
      'OPENSEARCH_MASTER_PASSWORD',
      'OPENSEARCH_APP_USERNAME',
      'OPENSEARCH_APP_PASSWORD',
    ]) {
      expect(source).toContain(`\${${name}:?`);
    }
  });
});
