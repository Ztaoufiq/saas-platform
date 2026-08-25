import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { ApiError } from '@/lib/api';

const mockDeleteProject = vi.fn();

vi.mock('@/lib/projects', () => ({
  deleteProject: (...args: unknown[]) => mockDeleteProject(...args),
}));

import { DELETE } from '../route';

const projectParams = { params: Promise.resolve({ id: 'proj-123' }) };

describe('DELETE /api/projects/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 200 on success', async () => {
    mockDeleteProject.mockResolvedValueOnce(undefined);
    const req = new NextRequest('http://localhost/api/projects/proj-123', {
      method: 'DELETE',
    });

    const res = await DELETE(req, projectParams);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(mockDeleteProject).toHaveBeenCalledWith('proj-123');
  });

  it('returns error status on ApiError', async () => {
    mockDeleteProject.mockRejectedValueOnce(new ApiError('Not found', 404));
    const req = new NextRequest('http://localhost/api/projects/proj-123', {
      method: 'DELETE',
    });

    const res = await DELETE(req, projectParams);
    expect(res.status).toBe(404);
    const json = await res.json();
    expect(json.error).toBe('Not found');
  });

  it('returns 500 on unknown error', async () => {
    mockDeleteProject.mockRejectedValueOnce(new Error('boom'));
    const req = new NextRequest('http://localhost/api/projects/proj-123', {
      method: 'DELETE',
    });

    const res = await DELETE(req, projectParams);
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.error).toBe('Erreur interne du serveur');
  });
});
