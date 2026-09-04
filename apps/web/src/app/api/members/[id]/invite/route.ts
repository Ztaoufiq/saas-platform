import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/route-handler';
import { inviteMember } from '@/lib/members';

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { id } = await params;

  try {
    await inviteMember(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
