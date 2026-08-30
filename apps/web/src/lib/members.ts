import { ApiError, apiFetch } from './api';

export interface Member {
  id: string;
  tenantId: string;
  email: string;
  displayName: string;
  role: string;
  createdAt: string;
}

export type MemberRole = 'owner' | 'admin' | 'member';

export async function fetchMembers(): Promise<Member[] | null> {
  try {
    const page = await apiFetch<{ items: Member[]; nextCursor: string | null }>(
      '/users',
    );
    return page.items;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export async function updateMemberRole(
  id: string,
  role: MemberRole,
): Promise<void> {
  await apiFetch<unknown>(`/users/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ role }),
  });
}

export async function removeMember(id: string): Promise<void> {
  await apiFetch<unknown>(`/users/${id}`, { method: 'DELETE' });
}

export async function inviteMember(id: string): Promise<void> {
  await apiFetch<unknown>(`/users/${id}/invite`, { method: 'POST' });
}
