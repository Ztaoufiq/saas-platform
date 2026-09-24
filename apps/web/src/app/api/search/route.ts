import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/route-handler';
import { searchDocuments } from '@/lib/search';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const MAX_FROM = 9_900;

interface SearchQuery {
  q: string;
  limit: number;
  from: number;
}

function parseLimit(raw: string | null): number | null {
  if (raw === null) return DEFAULT_LIMIT;
  if (raw.trim().length === 0) return null;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 1 && value <= MAX_LIMIT
    ? value
    : null;
}

function parseFrom(raw: string | null): number | null {
  if (raw === null) return 0;
  if (raw.trim().length === 0) return null;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 0 && value <= MAX_FROM
    ? value
    : null;
}

function parseSearchQuery(
  searchParams: URLSearchParams,
): SearchQuery | NextResponse {
  const q = searchParams.get('q');

  if (typeof q !== 'string' || q.trim().length < 2 || q.trim().length > 100) {
    return NextResponse.json(
      {
        error:
          'Le champ q est requis et doit contenir entre 2 et 100 caractères',
      },
      { status: 400 },
    );
  }

  const limit = parseLimit(searchParams.get('limit'));
  if (limit === null) {
    return NextResponse.json(
      {
        error: 'limit doit être un entier entre 1 et 100',
      },
      { status: 400 },
    );
  }

  const from = parseFrom(searchParams.get('from'));
  if (from === null) {
    return NextResponse.json(
      {
        error: 'from doit être un entier entre 0 et 9900',
      },
      { status: 400 },
    );
  }

  return { q: q.trim(), limit, from };
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const query = parseSearchQuery(req.nextUrl.searchParams);
  if (query instanceof NextResponse) return query;

  try {
    const result = await searchDocuments(query);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}