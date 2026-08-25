import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { ApiError } from '@/lib/api';

const mockCreateProject = vi.fn();

vi.mock('@/lib/projects', () => ({
  createProject: (...args: unknown[]) => mockCreateProject(...args),
}));

import { POST } from '../route';

function postRequest(body: unknown) {
  return new NextRequest('http://localhost/api/projects', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

describe('POST /api/projects', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 400 on invalid JSON body', async () => {
    const req = new NextRequest('http://localhost/api/projects', {
      method: 'POST',
      body: 'not-json',
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('Requête invalide');
  });

  it('returns 400 when name is not a string', async () => {
    const res = await POST(postRequest({ name: 123, slug: 'valid' }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('Le nom et le slug sont requis');
  });

  it('returns 400 when slug is not a string', async () => {
    const res = await POST(postRequest({ name: 'Valid', slug: 123 }));
    expect(res.status).toBe(400);
  });

  it('returns 400 when name is too short', async () => {
    const res = await POST(postRequest({ name: 'A', slug: 'valid' }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain('2 et 120');
  });

  it('returns 400 when name is too long', async () => {
    const res = await POST(postRequest({ name: 'A'.repeat(121), slug: 'valid' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('2 et 120');
  });

  it('returns 400 when slug has uppercase letters', async () => {
    const res = await POST(postRequest({ name: 'Test', slug: 'Invalid-Slug' }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain('minuscules');
  });

  it('returns 400 when slug has underscores', async () => {
    const res = await POST(postRequest({ name: 'Test', slug: 'invalid_slug' }));
    expect(res.status).toBe(400);
  });

  it('returns 400 when slug is too short', async () => {
    const res = await POST(postRequest({ name: 'Test', slug: 'A' }));
    expect(res.status).toBe(400);
  });

  it('returns 400 when slug is too long', async () => {
    const res = await POST(postRequest({ name: 'Test', slug: 'a'.repeat(81) }));
    expect(res.status).toBe(400);
  });

  it('returns 200 on success', async () => {
    mockCreateProject.mockResolvedValueOnce(undefined);

    const res = await POST(
      postRequest({ name: 'My Project', slug: 'my-project', description: 'A desc' }),
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(mockCreateProject).toHaveBeenCalledWith({
      name: 'My Project',
      slug: 'my-project',
      description: 'A desc',
    });
  });

  it('passes description as null when not a string', async () => {
    mockCreateProject.mockResolvedValueOnce(undefined);

    const res = await POST(
      postRequest({ name: 'My Project', slug: 'my-project', description: 123 }),
    );
    expect(res.status).toBe(200);
    expect(mockCreateProject).toHaveBeenCalledWith({
      name: 'My Project',
      slug: 'my-project',
      description: null,
    });
  });

  it('returns 401 on ApiError 401', async () => {
    mockCreateProject.mockRejectedValueOnce(new ApiError('Unauthorized', 401));

    const res = await POST(
      postRequest({ name: 'Test', slug: 'test' }),
    );
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe('non authentifié');
  });

  it('returns 500 on unknown error', async () => {
    mockCreateProject.mockRejectedValueOnce(new Error('boom'));

    const res = await POST(
      postRequest({ name: 'Test', slug: 'test' }),
    );
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.error).toBe('Erreur interne du serveur');
  });
});
