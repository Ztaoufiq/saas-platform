import { GitDocumentDiscovery } from '../src/infrastructure/discovery/git-document-discovery.js';

describe('GitDocumentDiscovery', () => {
  it('calls git ls-files -z -- .opencode and applies the single document policy', async () => {
    const runGit = jest.fn(async () =>
      [
        '.opencode/docs/architecture.md',
        '.opencode/TASKS.md',
        '.opencode/context.md',
        '.opencode/contexts/project-context.md',
        '.opencode/rules/security.md',
        '.opencode/tests/scenarios/tenant-isolation.md',
        '.opencode/skills/api-caller/SKILL.md',
        '.opencode/commands/analyse.md',
        '.opencode/agents/codegen.md',
        '.opencode/workflows/event-driven.md',
        'apps/api/src/main.ts',
        '',
      ].join('\0'),
    );
    const readMtime = jest.fn(async () => new Date('2026-12-30T12:00:00.000Z'));
    const files = await new GitDocumentDiscovery('/workspace', {
      runGit,
      readMtime,
    }).discover();

    expect(runGit).toHaveBeenCalledWith('/workspace');
    expect(files.map((file) => file.path)).toEqual([
      '.opencode/commands/analyse.md',
      '.opencode/docs/architecture.md',
      '.opencode/rules/security.md',
      '.opencode/skills/api-caller/SKILL.md',
      '.opencode/tests/scenarios/tenant-isolation.md',
      '.opencode/workflows/event-driven.md',
    ]);
    expect(files[0]?.lastModified).toBe('2026-12-30T12:00:00.000Z');
    expect(readMtime).toHaveBeenCalledTimes(6);
  });

  it('skips tracked files deleted from the working tree so sync can remove them', async () => {
    const runGit = jest.fn(async () =>
      [
        '.opencode/docs/deleted.md',
        '.opencode/docs/kept.md',
        '',
      ].join('\0'),
    );
    const missing = Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    const readMtime = jest.fn(async (absolutePath: string) => {
      if (absolutePath.endsWith('deleted.md')) {
        throw missing;
      }
      return new Date('2026-12-30T12:00:00.000Z');
    });

    const files = await new GitDocumentDiscovery('/workspace', {
      runGit,
      readMtime,
    }).discover();

    expect(files).toEqual([
      {
        path: '.opencode/docs/kept.md',
        lastModified: '2026-12-30T12:00:00.000Z',
      },
    ]);
    expect(readMtime).toHaveBeenCalledTimes(2);
  });

  it('propagates non-ENOENT stat errors', async () => {
    const runGit = jest.fn(async () => '.opencode/docs/unreadable.md\0');
    const readMtime = jest.fn(async () => {
      throw Object.assign(new Error('EACCES'), { code: 'EACCES' });
    });

    await expect(
      new GitDocumentDiscovery('/workspace', { runGit, readMtime }).discover(),
    ).rejects.toThrow('EACCES');
  });
});
