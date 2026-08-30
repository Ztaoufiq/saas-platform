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

import { fetchMembers, updateMemberRole, removeMember, inviteMember } from '../members';

describe('fetchMembers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns members array on success', async () => {
    const members = [
      { id: 'u1', tenantId: 't1', email: 'a@b.com', displayName: 'Alice', role: 'admin', createdAt: '2025-01-01' },
    ];
    mockApiFetch.mockResolvedValueOnce({ items: members, nextCursor: null });

    const result = await fetchMembers();
    expect(result).toEqual(members);
    expect(mockApiFetch).toHaveBeenCalledWith('/users');
  });

  it('returns null on 401', async () => {
    mockApiFetch.mockRejectedValueOnce(new ApiError('Unauthorized', 401));

    const result = await fetchMembers();
    expect(result).toBeNull();
  });

  it('rethrows non-401 errors', async () => {
    mockApiFetch.mockRejectedValueOnce(new ApiError('Server error', 500));

    await expect(fetchMembers()).rejects.toThrow('Server error');
  });
});

describe('updateMemberRole', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls apiFetch with PATCH and role body', async () => {
    mockApiFetch.mockResolvedValueOnce(undefined);

    await updateMemberRole('user-123', 'admin');

    expect(mockApiFetch).toHaveBeenCalledWith('/users/user-123', {
      method: 'PATCH',
      body: JSON.stringify({ role: 'admin' }),
    });
  });
});

describe('removeMember', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls apiFetch with DELETE', async () => {
    mockApiFetch.mockResolvedValueOnce(undefined);

    await removeMember('user-456');

    expect(mockApiFetch).toHaveBeenCalledWith('/users/user-456', {
      method: 'DELETE',
    });
  });
});

describe('inviteMember', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls apiFetch with POST', async () => {
    mockApiFetch.mockResolvedValueOnce(undefined);

    await inviteMember('user-789');

    expect(mockApiFetch).toHaveBeenCalledWith('/users/user-789/invite', {
      method: 'POST',
    });
  });
});
