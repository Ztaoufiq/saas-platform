'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { Member, MemberRole } from '@/lib/members';

interface MembersClientProps {
  members: Member[];
  currentUserId: string;
  currentUserRole: string;
}

const errorStyle = { color: '#b91c1c' } as const;

export default function MembersClient({
  members,
  currentUserId,
  currentUserRole,
}: MembersClientProps) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  async function handleRoleChange(id: string, role: MemberRole) {
    setError(null);
    setUpdatingId(id);
    try {
      const response = await fetch(`/api/members/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!response.ok) {
        if (response.status === 401) {
          router.push('/login');
          return;
        }
        setError(body?.error ?? 'Échec de la mise à jour du rôle.');
        return;
      }
      router.refresh();
    } catch {
      setError('Erreur réseau, veuillez réessayer.');
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleRemove(id: string) {
    if (!confirm('Retirer ce membre ?')) return;
    setError(null);
    setRemovingId(id);
    try {
      const response = await fetch(`/api/members/${id}`, {
        method: 'DELETE',
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!response.ok) {
        if (response.status === 401) {
          router.push('/login');
          return;
        }
        setError(body?.error ?? 'Échec du retrait du membre.');
        return;
      }
      router.refresh();
    } catch {
      setError('Erreur réseau, veuillez réessayer.');
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <div>
      {members.length > 0 && (
        <ul>
          {members.map((member) => {
            const isSelf = member.id === currentUserId;
            const canManage =
              currentUserRole === 'owner' || currentUserRole === 'admin';
            const showOwnerOption =
              currentUserRole === 'owner' || member.role === 'owner';
            return (
              <li
                key={member.id}
                style={{
                  marginBottom: '0.75rem',
                  padding: '0.75rem',
                  border: '1px solid #e2e8f0',
                  borderRadius: 6,
                  listStyle: 'none',
                }}
              >
                <strong>{member.displayName}</strong>{' '}
                <span style={{ color: '#475569' }}>({member.email})</span>
                {isSelf ? (
                  <span style={{ color: '#64748b' }}> (vous)</span>
                ) : null}
                <p style={{ margin: '0.25rem 0', color: '#64748b' }}>
                  Rôle : {member.role} · Inscrit le{' '}
                  {new Date(member.createdAt).toLocaleDateString('fr-FR')}
                </p>
                {!isSelf && canManage ? (
                  <div style={{ marginTop: '0.5rem' }}>
                    <select
                      value={member.role}
                      onChange={(event) =>
                        void handleRoleChange(
                          member.id,
                          event.target.value as MemberRole,
                        )
                      }
                      disabled={
                        updatingId === member.id || removingId === member.id
                      }
                    >
                      {showOwnerOption ? (
                        <option value="owner">owner</option>
                      ) : null}
                      <option value="admin">admin</option>
                      <option value="member">member</option>
                    </select>{' '}
                    <button
                      type="button"
                      onClick={() => void handleRemove(member.id)}
                      disabled={
                        removingId === member.id || updatingId === member.id
                      }
                      style={errorStyle}
                    >
                      Retirer
                    </button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {error ? <p style={errorStyle}>{error}</p> : null}
    </div>
  );
}
