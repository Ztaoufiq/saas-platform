import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { ApiError } from '@/lib/api';

const mockUpdateMemberRole = vi.fn();
const mockRemoveMember = vi.fn();

vi.mock('@/lib/members', () => ({
  updateMemberRole: (...args: unknown[]) => mockUpdateMemberRole(...args),
  removeMember: (...args: unknown[]) => mockRemoveMember(...args),
}));

import { PATCH, DELETE } from '../route';

function patchRequest(role?: unknown) {
  const body = role !== undefined ? { role } : {};
  return new NextRequest('http://localhost/api/members/user-123', {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

const memberParams = { params: Promise.resolve({ id: 'user-123' }) };

describe('PATCH /api/members/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 400 on invalid JSON body', async () => {
    const req = new NextRequest('http://localhost/api/members/user-123', {
      method: 'PATCH',
      body: 'not-json',
    });

    const res = await PATCH(req, memberParams);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('Requête invalide');
  });

  it('returns 400 on invalid role', async () => {
    const req = patchRequest('superadmin');

    const res = await PATCH(req, memberParams);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain('owner');
  });

  it('returns 400 when role is missing', async () => {
    const req = patchRequest(undefined);

    const res = await PATCH(req, memberParams);
    expect(res.status).toBe(400);
  });

  it('returns 200 on success', async () => {
    mockUpdateMemberRole.mockResolvedValueOnce(undefined);
    const req = patchRequest('admin');

    const res = await PATCH(req, memberParams);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(mockUpdateMemberRole).toHaveBeenCalledWith('user-123', 'admin');
  });

  it('returns 401 on ApiError 401', async () => {
    mockUpdateMemberRole.mockRejectedValueOnce(new ApiError('Unauthorized', 401));
    const req = patchRequest('admin');

    const res = await PATCH(req, memberParams);
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe('non authentifié');
  });

  it('returns error status and message on other ApiError', async () => {
    mockUpdateMemberRole.mockRejectedValueOnce(new ApiError('Not found', 404));
    const req = patchRequest('admin');

    const res = await PATCH(req, memberParams);
    expect(res.status).toBe(404);
    const json = await res.json();
    expect(json.error).toBe('Not found');
  });

  it('returns 500 on unknown error', async () => {
    mockUpdateMemberRole.mockRejectedValueOnce(new Error('unexpected'));
    const req = patchRequest('admin');

    const res = await PATCH(req, memberParams);
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.error).toBe('Erreur interne du serveur');
  });
});

describe('DELETE /api/members/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 200 on success', async () => {
    mockRemoveMember.mockResolvedValueOnce(undefined);
    const req = new NextRequest('http://localhost/api/members/user-123', {
      method: 'DELETE',
    });

    const res = await DELETE(req, memberParams);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(mockRemoveMember).toHaveBeenCalledWith('user-123');
  });

  it('returns error status on ApiError', async () => {
    mockRemoveMember.mockRejectedValueOnce(new ApiError('Forbidden', 403));
    const req = new NextRequest('http://localhost/api/members/user-123', {
      method: 'DELETE',
    });

    const res = await DELETE(req, memberParams);
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe('Forbidden');
  });

  it('returns 500 on unknown error', async () => {
    mockRemoveMember.mockRejectedValueOnce(new Error('boom'));
    const req = new NextRequest('http://localhost/api/members/user-123', {
      method: 'DELETE',
    });

    const res = await DELETE(req, memberParams);
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.error).toBe('Erreur interne du serveur');
  });
});
