import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ApiError } from '../api';

const mockApiFetch = vi.fn();

vi.mock('../api', () => ({
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
  ApiError: class ApiError extends Error {
    constructor(
      message: string,
      public readonly status: number,
    ) {
      super(message);
      this.name = 'ApiError';
    }
  },
}));

import { fetchProjects, createProject, deleteProject } from '../projects';

describe('fetchProjects', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns projects array on success', async () => {
    const projects = [
      {
        id: 'p1',
        tenantId: 't1',
        name: 'My Project',
        slug: 'my-project',
        description: null,
        createdAt: '2025-01-01',
        updatedAt: '2025-01-01',
      },
    ];
    mockApiFetch.mockResolvedValueOnce({ items: projects, nextCursor: null });

    const result = await fetchProjects();
    expect(result).toEqual(projects);
    expect(mockApiFetch).toHaveBeenCalledWith('/projects');
  });

  it('returns null on 401', async () => {
    mockApiFetch.mockRejectedValueOnce(new ApiError('Unauthorized', 401));

    const result = await fetchProjects();
    expect(result).toBeNull();
  });

  it('rethrows non-401 errors', async () => {
    mockApiFetch.mockRejectedValueOnce(new ApiError('Server error', 500));

    await expect(fetchProjects()).rejects.toThrow('Server error');
  });
});

describe('createProject', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls apiFetch with POST and project body', async () => {
    mockApiFetch.mockResolvedValueOnce(undefined);

    await createProject({ name: 'Test', slug: 'test', description: 'desc' });

    expect(mockApiFetch).toHaveBeenCalledWith('/projects', {
      method: 'POST',
      body: JSON.stringify({ name: 'Test', slug: 'test', description: 'desc' }),
    });
  });
});

describe('deleteProject', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls apiFetch with DELETE', async () => {
    mockApiFetch.mockResolvedValueOnce(undefined);

    await deleteProject('proj-123');

    expect(mockApiFetch).toHaveBeenCalledWith('/projects/proj-123', {
      method: 'DELETE',
    });
  });
});
