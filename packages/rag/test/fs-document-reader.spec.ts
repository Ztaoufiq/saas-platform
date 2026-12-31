import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FsDocumentReader } from '../src/infrastructure/discovery/fs-document-reader.js';
import { DocumentPolicyError } from '../src/domain/errors.js';

describe('FsDocumentReader', () => {
  it('reads allowed markdown files and rejects paths outside the allowlist', async () => {
    const root = mkdtempSync(join(tmpdir(), 'rag-reader-'));
    try {
      const allowed = '.opencode/docs/architecture.md';
      mkdirSync(join(root, '.opencode/docs'), { recursive: true });
      writeFileSync(join(root, allowed), '# Architecture\n');
      const reader = new FsDocumentReader(root);
      expect(await reader.read(allowed)).toBe('# Architecture\n');
      await expect(reader.read('.opencode/TASKS.md')).rejects.toThrow(DocumentPolicyError);
      await expect(reader.read('../../etc/passwd')).rejects.toThrow(DocumentPolicyError);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
