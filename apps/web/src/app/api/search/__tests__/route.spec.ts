import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { ApiError } from '@/lib/api';

const mockSearchDocuments = vi.fn();

vi.mock('@/lib/search', () => ({
  searchDocuments: (...args: unknown[]) => mockSearchDocuments(...args),
}));

import { GET } from '../route';

function getRequest(url: string) {
  return new NextRequest(`http://localhost${url}`);
}

describe('GET /api/search', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 400 when q is missing', async () => {
    const res = await GET(getRequest('/api/search'));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('q');
  });

  it('returns 400 when q is too short', async () => {
    const res = await GET(getRequest('/api/search?q=a'));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain('2 et 100');
  });

  it('returns 400 when q contains only whitespace', async () => {
    const res = await GET(getRequest('/api/search?q=%20%20'));
    expect(res.status).toBe(400);
  });

  it('returns 400 when q is too long', async () => {
    const q = 'a'.repeat(101);
    const res = await GET(getRequest(`/api/search?q=${encodeURIComponent(q)}`));
    expect(res.status).toBe(400);
  });

  it('returns 400 when limit is not an integer', async () => {
    const res = await GET(getRequest('/api/search?q=foo&limit=abc'));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain('limit');
  });

  it('returns 400 when limit is out of bounds', async () => {
    const tooSmall = await GET(getRequest('/api/search?q=foo&limit=0'));
    expect(tooSmall.status).toBe(400);

    const tooBig = await GET(getRequest('/api/search?q=foo&limit=101'));
    expect(tooBig.status).toBe(400);

    const empty = await GET(getRequest('/api/search?q=foo&limit='));
    expect(empty.status).toBe(400);
  });

  it('returns 400 when from is out of bounds', async () => {
    const negative = await GET(getRequest('/api/search?q=foo&from=-1'));
    expect(negative.status).toBe(400);

    const tooBig = await GET(getRequest('/api/search?q=foo&from=9901'));
    expect(tooBig.status).toBe(400);

    const notInteger = await GET(getRequest('/api/search?q=foo&from=1.5'));
    expect(notInteger.status).toBe(400);

    const empty = await GET(getRequest('/api/search?q=foo&from='));
    expect(empty.status).toBe(400);

    const whitespace = await GET(getRequest('/api/search?q=foo&from=%20'));
    expect(whitespace.status).toBe(400);
  });

  it('uses default limit and from when absent', async () => {
    mockSearchDocuments.mockResolvedValueOnce({
      items: [],
      total: 0,
      nextFrom: null,
    });

    const res = await GET(getRequest('/api/search?q=foo'));
    expect(res.status).toBe(200);
    expect(mockSearchDocuments).toHaveBeenCalledWith({
      q: 'foo',
      limit: 20,
      from: 0,
    });
  });

  it('trims q before delegating', async () => {
    mockSearchDocuments.mockResolvedValueOnce({
      items: [],
      total: 0,
      nextFrom: null,
    });

    await GET(getRequest('/api/search?q=%20%20foo%20%20'));
    expect(mockSearchDocuments).toHaveBeenCalledWith({
      q: 'foo',
      limit: 20,
      from: 0,
    });
  });

  it('returns search results on success', async () => {
    const results = {
      items: [
        {
          resourceType: 'project',
          resourceId: 'proj-1',
          fields: { name: 'My Project' },
        },
      ],
      total: 1,
      nextFrom: null,
    };
    mockSearchDocuments.mockResolvedValueOnce(results);

    const res = await GET(
      getRequest('/api/search?q=foo&limit=10&from=90'),
    );
    expect(res.status).toBe(200);
    expect(mockSearchDocuments).toHaveBeenCalledWith({
      q: 'foo',
      limit: 10,
      from: 90,
    });
    expect(await res.json()).toEqual(results);
  });

  it('returns 401 on ApiError 401', async () => {
    mockSearchDocuments.mockRejectedValueOnce(new ApiError('non authentifié', 401));

    const res = await GET(getRequest('/api/search?q=foo'));
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe('non authentifié');
  });

  it('returns 503 on service unavailable', async () => {
    mockSearchDocuments.mockRejectedValueOnce(
      new ApiError('Service de recherche indisponible', 503),
    );

    const res = await GET(getRequest('/api/search?q=foo'));
    expect(res.status).toBe(503);
    const json = await res.json();
    expect(json.error).toBe('Service de recherche indisponible');
  });

  it('returns 500 on unknown error', async () => {
    mockSearchDocuments.mockRejectedValueOnce(new Error('boom'));

    const res = await GET(getRequest('/api/search?q=foo'));
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.error).toBe('Erreur interne du serveur');
  });
});