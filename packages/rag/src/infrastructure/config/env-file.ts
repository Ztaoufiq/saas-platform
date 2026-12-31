import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export function findRepositoryRoot(startDir: string = process.cwd()): string | null {
  let current = resolve(startDir);
  for (;;) {
    if (
      existsSync(join(current, 'package.json')) &&
      existsSync(join(current, 'docker-compose.yml'))
    ) {
      return current;
    }
    const parent = dirname(current);
    if (parent === current) {
      return null;
    }
    current = parent;
  }
}

export function loadRootEnvFile(
  root: string | null = findRepositoryRoot(),
  loadEnvFile: (path: string) => void = (path) => process.loadEnvFile(path),
): string | null {
  if (root === null) {
    return null;
  }
  const envPath = join(root, '.env');
  if (!existsSync(envPath)) {
    return null;
  }
  loadEnvFile(envPath);
  return envPath;
}
