import { cookies } from 'next/headers';
import { ACCESS_TOKEN_COOKIE, TENANT_COOKIE } from './auth';
import { ApiError } from './api';
import { searchUrl } from './api-config';

export type SearchResourceType = 'user' | 'project' | 'invoice' | 'subscription';

export interface SearchHit {
  resourceType: SearchResourceType;
  resourceId: string;
  fields: Record<string, unknown>;
}

export interface SearchResponse {
  items: SearchHit[];
  total: number;
  nextFrom: number | null;
}

export interface SearchParams {
  q: string;
  limit: number;
  from: number;
}

export async function searchDocuments({
  q,
  limit,
  from,
}: SearchParams): Promise<SearchResponse> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ACCESS_TOKEN_COOKIE)?.value;
  const tenantId = cookieStore.get(TENANT_COOKIE)?.value;

  if (!token || !tenantId) {
    throw new ApiError('non authentifié', 401);
  }

  const query = new URLSearchParams({
    q,
    limit: String(limit),
    from: String(from),
  });

  let response: Response;
  try {
    response = await fetch(searchUrl(`/search?${query.toString()}`), {
      headers: {
        Authorization: `Bearer ${token}`,
        'x-tenant-id': tenantId,
      },
      cache: 'no-store',
    });
  } catch {
    throw new ApiError('Service de recherche indisponible', 503);
  }

  if (!response.ok) {
    if (response.status === 401) {
      throw new ApiError('non authentifié', 401);
    }
    throw new ApiError(`Erreur recherche ${response.status}`, response.status);
  }

  return (await response.json()) as SearchResponse;
}