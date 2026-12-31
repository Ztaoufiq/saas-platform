import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  findRepositoryRoot,
  loadRootEnvFile,
} from '../src/infrastructure/config/env-file.js';

describe('root env file', () => {
  it('finds the repository root from a nested directory', () => {
    expect(findRepositoryRoot(join(process.cwd(), 'test'))).toBe(process.cwd().replace(/\/packages\/rag$/, ''));
  });

  it('delegates to process.loadEnvFile for the root .env only', () => {
    const dir = mkdtempSync(join(tmpdir(), 'rag-env-'));
    try {
      writeFileSync(join(dir, '.env'), 'RAG_POSTGRES_PASSWORD=from_file_password\n');
      writeFileSync(join(dir, '.env.local'), 'RAG_POSTGRES_PASSWORD=from_other_file\n');
      const calls: string[] = [];
      const result = loadRootEnvFile(dir, (path) => calls.push(path));
      expect(result).toBe(join(dir, '.env'));
      expect(calls).toEqual([join(dir, '.env')]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('honours process.env precedence with native Node 22 loadEnvFile', () => {
    const dir = mkdtempSync(join(tmpdir(), 'rag-env-native-'));
    try {
      writeFileSync(
        join(dir, '.env'),
        'RAG_NATIVE_FROM_FILE=from_file\nRAG_NATIVE_PRESET=from_file\n',
      );
      const output = execFileSync(
        process.execPath,
        [
          '-e',
          'process.env.RAG_NATIVE_PRESET = "from_process";' +
            `process.loadEnvFile(${JSON.stringify(join(dir, '.env'))});` +
            'console.log(JSON.stringify([process.env.RAG_NATIVE_FROM_FILE, process.env.RAG_NATIVE_PRESET]));',
        ],
        { encoding: 'utf8' },
      );
      expect(JSON.parse(output)).toEqual(['from_file', 'from_process']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('returns null when no root .env exists', () => {
    const dir = mkdtempSync(join(tmpdir(), 'rag-no-env-'));
    try {
      expect(loadRootEnvFile(dir)).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
