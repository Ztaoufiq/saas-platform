import { NextRequest, NextResponse } from 'next/server';
import { confirmProjectAttachment } from '@/lib/project-attachments';
import { handleApiError } from '@/lib/route-handler';

interface ConfirmParams {
  params: Promise<{ id: string; attachmentId: string }>;
}

export async function POST(
  _req: NextRequest,
  { params }: ConfirmParams,
): Promise<NextResponse> {
  const { id, attachmentId } = await params;

  try {
    const attachment = await confirmProjectAttachment(id, attachmentId);
    return NextResponse.json(attachment);
  } catch (error) {
    return handleApiError(error);
  }
}
