import { NextResponse } from 'next/server';
import { ApiError } from './api';

const UNAUTHENTICATED_MESSAGE = 'non authentifié';
const INTERNAL_ERROR_MESSAGE = 'Erreur interne du serveur';

export function handleApiError(error: unknown): NextResponse {
  if (error instanceof ApiError) {
    return NextResponse.json(
      {
        error:
          error.status === 401 ? UNAUTHENTICATED_MESSAGE : error.message,
      },
      { status: error.status },
    );
  }

  return NextResponse.json(
    { error: INTERNAL_ERROR_MESSAGE },
    { status: 500 },
  );
}
