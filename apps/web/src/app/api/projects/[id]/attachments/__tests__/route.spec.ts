import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { ApiError } from '@/lib/api';

const mockCreate = vi.fn();
const mockList = vi.fn();

vi.mock('@/lib/project-attachments', () => ({
  MAX_OBJECT_SIZE_BYTES: 25 * 1024 * 1024,
  createProjectAttachment: (...args: unknown[]) => mockCreate(...args),
  listProjectAttachments: (...args: unknown[]) => mockList(...args),
}));

import { GET, POST } from '../route';

const params = { params: Promise.resolve({ id: 'proj-123' }) };
const CHECKSUM = 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=';

const validBody = {
  fileName: 'report.pdf',
  contentType: 'application/pdf',
  contentLength: 1234,
  checksumSha256: CHECKSUM,
};

function postRequest(body: unknown) {
  return new NextRequest('http://localhost/api/projects/proj-123/attachments', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

function getRequest(query = '') {
  return new NextRequest(
    `http://localhost/api/projects/proj-123/attachments${query}`,
  );
}

describe('GET /api/projects/[id]/attachments', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns the paginated list', async () => {
    mockList.mockResolvedValueOnce({ items: [], nextCursor: null });
    const res = await GET(getRequest('?limit=10'), params);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [], nextCursor: null });
    expect(mockList).toHaveBeenCalledWith('proj-123', {
      limit: 10,
      cursor: null,
    });
  });

  it('defaults limit to 20', async () => {
    mockList.mockResolvedValueOnce({ items: [], nextCursor: null });
    await GET(getRequest(), params);
    expect(mockList).toHaveBeenCalledWith('proj-123', {
      limit: 20,
      cursor: null,
    });
  });

  it('returns 400 on an invalid limit', async () => {
    const res = await GET(getRequest('?limit=0'), params);
    expect(res.status).toBe(400);
    expect(mockList).not.toHaveBeenCalled();
  });

  it('maps ApiError status', async () => {
    mockList.mockRejectedValueOnce(new ApiError('forbidden', 403));
    const res = await GET(getRequest(), params);
    expect(res.status).toBe(403);
  });
});

describe('POST /api/projects/[id]/attachments', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 400 on invalid JSON', async () => {
    const req = new NextRequest(
      'http://localhost/api/projects/proj-123/attachments',
      { method: 'POST', body: 'not-json' },
    );
    const res = await POST(req, params);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Requête invalide');
  });

  it('returns 400 when fileName is missing', async () => {
    const res = await POST(postRequest({ ...validBody, fileName: '' }), params);
    expect(res.status).toBe(400);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('returns 400 when contentLength exceeds the maximum', async () => {
    const res = await POST(
      postRequest({ ...validBody, contentLength: 25 * 1024 * 1024 + 1 }),
      params,
    );
    expect(res.status).toBe(400);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('returns 400 when the checksum is invalid', async () => {
    const res = await POST(
      postRequest({ ...validBody, checksumSha256: 'nope' }),
      params,
    );
    expect(res.status).toBe(400);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('returns 201 with the attachment and upload', async () => {
    const created = {
      attachment: { id: 'att-1', status: 'pending' },
      upload: { url: 'https://s3.example.com/signed' },
    };
    mockCreate.mockResolvedValueOnce(created);

    const res = await POST(postRequest(validBody), params);

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual(created);
    expect(mockCreate).toHaveBeenCalledWith('proj-123', validBody);
  });

  it('maps ApiError status', async () => {
    mockCreate.mockRejectedValueOnce(new ApiError('not found', 404));
    const res = await POST(postRequest(validBody), params);
    expect(res.status).toBe(404);
  });
});
