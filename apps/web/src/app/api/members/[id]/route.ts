import { NextRequest, NextResponse } from 'next/server';
import { ApiError } from '@/lib/api';
import type { MemberRole } from '@/lib/members';
import { removeMember, updateMemberRole } from '@/lib/members';

function isMemberRole(role: unknown): role is MemberRole {
  return role === 'owner' || role === 'admin' || role === 'member';
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { id } = await params;

  let payload: { role?: unknown };
  try {
    payload = (await req.json()) as { role?: unknown };
  } catch {
    return NextResponse.json(
      { error: 'Requête invalide' },
      { status: 400 },
    );
  }

  if (!isMemberRole(payload.role)) {
    return NextResponse.json(
      { error: 'Le rôle doit être l’un des suivants : owner, admin, member' },
      { status: 400 },
    );
  }

  try {
    await updateMemberRole(id, payload.role);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof ApiError) {
      return NextResponse.json(
        {
          error:
            error.status === 401
              ? 'non authentifié'
              : error.message,
        },
        { status: error.status },
      );
    }
    return NextResponse.json(
      { error: 'Erreur interne du serveur' },
      { status: 500 },
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { id } = await params;

  try {
    await removeMember(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof ApiError) {
      return NextResponse.json(
        {
          error:
            error.status === 401
              ? 'non authentifié'
              : error.message,
        },
        { status: error.status },
      );
    }
    return NextResponse.json(
      { error: 'Erreur interne du serveur' },
      { status: 500 },
    );
  }
}
