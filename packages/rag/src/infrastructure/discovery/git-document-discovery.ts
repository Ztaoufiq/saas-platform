import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { DocumentDiscovery } from '../../application/ports/document-discovery.js';
import { evaluateDocumentPolicy, normalizeDocumentPath } from '../../domain/document-policy.js';
import type { DiscoveredFile } from '../../domain/knowledge-chunk.js';

const execFileAsync = promisify(execFile);

function isMissingFileError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'ENOENT'
  );
}

export interface DiscoveryDependencies {
  readonly runGit?: (cwd: string) => Promise<string>;
  readonly readMtime?: (absolutePath: string) => Promise<Date>;
}

export class GitDocumentDiscovery implements DocumentDiscovery {
  constructor(
    private readonly repoRoot: string,
    private readonly deps: DiscoveryDependencies = {},
  ) {}

  async discover(): Promise<readonly DiscoveredFile[]> {
    const output = await (this.deps.runGit ?? GitDocumentDiscovery.runGit)(
      this.repoRoot,
    );
    const files: DiscoveredFile[] = [];

    for (const raw of output.split('\0')) {
      const path = normalizeDocumentPath(raw);
      if (path.length === 0) {
        continue;
      }
      if (!evaluateDocumentPolicy(path).allowed) {
        continue;
      }
      let mtime: Date;
      try {
        mtime = await (this.deps.readMtime ?? GitDocumentDiscovery.readMtime)(
          join(this.repoRoot, path),
        );
      } catch (error) {
        if (isMissingFileError(error)) {
          continue;
        }
        throw error;
      }
      files.push({ path, lastModified: mtime.toISOString() });
    }

    return files.sort((a, b) => a.path.localeCompare(b.path));
  }

  private static async runGit(cwd: string): Promise<string> {
    const { stdout } = await execFileAsync('git', ['ls-files', '-z', '--', '.opencode'], {
      cwd,
      maxBuffer: 8 * 1024 * 1024,
    });
    return stdout;
  }

  private static async readMtime(absolutePath: string): Promise<Date> {
    const info = await stat(absolutePath);
    return info.mtime;
  }
}
