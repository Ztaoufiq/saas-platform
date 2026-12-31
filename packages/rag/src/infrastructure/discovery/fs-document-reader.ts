import { readFile } from 'node:fs/promises';
import { isAbsolute, join, resolve, sep } from 'node:path';
import type { DocumentReader } from '../../application/ports/document-reader.js';
import { DocumentPolicyError } from '../../domain/errors.js';
import { evaluateDocumentPolicy, normalizeDocumentPath } from '../../domain/document-policy.js';

export class FsDocumentReader implements DocumentReader {
  constructor(private readonly repoRoot: string) {}

  async read(documentPath: string): Promise<string> {
    const normalized = normalizeDocumentPath(documentPath);
    const decision = evaluateDocumentPolicy(normalized);
    if (!decision.allowed) {
      throw new DocumentPolicyError(
        `Refusing to read document outside the RAG allowlist: "${documentPath}".`,
      );
    }
    if (isAbsolute(normalized)) {
      throw new DocumentPolicyError(`Invalid document path: "${documentPath}".`);
    }
    const root = resolve(this.repoRoot);
    const target = resolve(root, normalized);
    if (target !== root && !target.startsWith(`${root}${sep}`)) {
      throw new DocumentPolicyError(`Invalid document path: "${documentPath}".`);
    }
    return readFile(join(root, normalized), 'utf8');
  }
}
