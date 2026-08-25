import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { ApiError } from '@/lib/api';

const mockInviteMember = vi.fn();

vi.mock('@/lib/members', () => ({
  inviteMember: (...args: unknown[]) => mockInviteMember(...args),
}));

import { POST } from '../route';

const inviteParams = { params: Promise.resolve({ id: 'user-123' }) };

describe('POST /api/members/[id]/invite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 200 on success', async () => {
    mockInviteMember.mockResolvedValueOnce(undefined);
    const req = new NextRequest('http://localhost/api/members/user-123/invite', {
      method: 'POST',
    });

    const res = await POST(req, inviteParams);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(mockInviteMember).toHaveBeenCalledWith('user-123');
  });

  it('returns error status on ApiError', async () => {
    mockInviteMember.mockRejectedValueOnce(new ApiError('Not found', 404));
    const req = new NextRequest('http://localhost/api/members/user-123/invite', {
      method: 'POST',
    });

    const res = await POST(req, inviteParams);
    expect(res.status).toBe(404);
    const json = await res.json();
    expect(json.error).toBe('Not found');
  });

  it('returns 500 on unknown error', async () => {
    mockInviteMember.mockRejectedValueOnce(new Error('boom'));
    const req = new NextRequest('http://localhost/api/members/user-123/invite', {
      method: 'POST',
    });

    const res = await POST(req, inviteParams);
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.error).toBe('Erreur interne du serveur');
  });
});
