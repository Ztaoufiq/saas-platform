import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/route-handler';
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
    return handleApiError(error);
  }
}
