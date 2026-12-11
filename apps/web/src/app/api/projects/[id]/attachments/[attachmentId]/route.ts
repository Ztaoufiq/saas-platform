import { NextRequest, NextResponse } from 'next/server';
import { deleteProjectAttachment } from '@/lib/project-attachments';
import { handleApiError } from '@/lib/route-handler';

interface AttachmentParams {
  params: Promise<{ id: string; attachmentId: string }>;
}

export async function DELETE(
  _req: NextRequest,
  { params }: AttachmentParams,
): Promise<NextResponse> {
  const { id, attachmentId } = await params;

  try {
    await deleteProjectAttachment(id, attachmentId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
