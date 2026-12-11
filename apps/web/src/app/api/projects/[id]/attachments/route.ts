import { NextRequest, NextResponse } from 'next/server';
import {
  MAX_OBJECT_SIZE_BYTES,
  createProjectAttachment,
  listProjectAttachments,
} from '@/lib/project-attachments';
import { handleApiError } from '@/lib/route-handler';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const SHA256_BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4}){10}[A-Za-z0-9+/]{3}=$/;

interface CreateProjectAttachmentPayload {
  fileName?: unknown;
  contentType?: unknown;
  contentLength?: unknown;
  checksumSha256?: unknown;
}

interface ProjectParams {
  params: Promise<{ id: string }>;
}

function parseLimit(raw: string | null): number | null {
  if (raw === null) return DEFAULT_LIMIT;
  if (raw.trim().length === 0) return null;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 1 && value <= MAX_LIMIT
    ? value
    : null;
}

export async function GET(
  req: NextRequest,
  { params }: ProjectParams,
): Promise<NextResponse> {
  const { id } = await params;

  const limit = parseLimit(req.nextUrl.searchParams.get('limit'));
  if (limit === null) {
    return NextResponse.json(
      { error: 'limit doit être un entier entre 1 et 100' },
      { status: 400 },
    );
  }
  const cursor = req.nextUrl.searchParams.get('cursor');

  try {
    const page = await listProjectAttachments(id, { limit, cursor });
    return NextResponse.json(page);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  req: NextRequest,
  { params }: ProjectParams,
): Promise<NextResponse> {
  const { id } = await params;

  let payload: CreateProjectAttachmentPayload;
  try {
    payload = (await req.json()) as CreateProjectAttachmentPayload;
  } catch {
    return NextResponse.json({ error: 'Requête invalide' }, { status: 400 });
  }

  const { fileName, contentType, contentLength, checksumSha256 } = payload;
  if (typeof fileName !== 'string' || fileName.length < 1 || fileName.length > 255) {
    return NextResponse.json(
      { error: 'Le nom du fichier doit contenir entre 1 et 255 caractères' },
      { status: 400 },
    );
  }
  if (
    typeof contentType !== 'string' ||
    contentType.length < 1 ||
    contentType.length > 255
  ) {
    return NextResponse.json(
      { error: 'Le type de contenu doit contenir entre 1 et 255 caractères' },
      { status: 400 },
    );
  }
  if (
    typeof contentLength !== 'number' ||
    !Number.isInteger(contentLength) ||
    contentLength < 1 ||
    contentLength > MAX_OBJECT_SIZE_BYTES
  ) {
    return NextResponse.json(
      {
        error: `La taille doit être un entier entre 1 et ${MAX_OBJECT_SIZE_BYTES} octets`,
      },
      { status: 400 },
    );
  }
  if (
    typeof checksumSha256 !== 'string' ||
    !SHA256_BASE64_PATTERN.test(checksumSha256)
  ) {
    return NextResponse.json(
      { error: 'Le checksum SHA-256 (base64) est requis' },
      { status: 400 },
    );
  }

  try {
    const result = await createProjectAttachment(id, {
      fileName,
      contentType,
      contentLength,
      checksumSha256,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
