import { NextRequest, NextResponse } from 'next/server';
import { ApiError } from '@/lib/api';
import { deleteProject } from '@/lib/projects';

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { id } = await params;

  try {
    await deleteProject(id);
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
