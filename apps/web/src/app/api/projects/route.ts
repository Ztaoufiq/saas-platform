import { NextRequest, NextResponse } from 'next/server';
import { ApiError } from '@/lib/api';
import { createProject } from '@/lib/projects';

interface CreateProjectPayload {
  name?: unknown;
  slug?: unknown;
  description?: unknown;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  let payload: CreateProjectPayload;
  try {
    payload = (await req.json()) as CreateProjectPayload;
  } catch {
    return NextResponse.json(
      { error: 'Requête invalide' },
      { status: 400 },
    );
  }

  const { name, slug, description } = payload;
  if (typeof name !== 'string' || typeof slug !== 'string') {
    return NextResponse.json(
      { error: 'Le nom et le slug sont requis' },
      { status: 400 },
    );
  }
  if (name.length < 2 || name.length > 120) {
    return NextResponse.json(
      { error: 'Le nom doit contenir entre 2 et 120 caractères' },
      { status: 400 },
    );
  }
  if (
    slug.length < 2 ||
    slug.length > 80 ||
    !/^[a-z0-9-]+$/.test(slug)
  ) {
    return NextResponse.json(
      {
        error:
          'Le slug doit contenir entre 2 et 80 caractères et utiliser uniquement des lettres minuscules, des chiffres et des tirets',
      },
      { status: 400 },
    );
  }

  try {
    await createProject({
      name,
      slug,
      description: typeof description === 'string' ? description : null,
    });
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
