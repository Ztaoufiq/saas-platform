import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { ApiError } from '@/lib/api';

const mockDelete = vi.fn();
const mockConfirm = vi.fn();

vi.mock('@/lib/project-attachments', () => ({
  deleteProjectAttachment: (...args: unknown[]) => mockDelete(...args),
  confirmProjectAttachment: (...args: unknown[]) => mockConfirm(...args),
}));

import { DELETE } from '../route';
import { POST } from '../confirm/route';

const params = {
  params: Promise.resolve({ id: 'proj-123', attachmentId: 'att-1' }),
};

describe('DELETE /api/projects/[id]/attachments/[attachmentId]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 200 on success', async () => {
    mockDelete.mockResolvedValueOnce(undefined);
    const req = new NextRequest(
      'http://localhost/api/projects/proj-123/attachments/att-1',
      { method: 'DELETE' },
    );

    const res = await DELETE(req, params);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(mockDelete).toHaveBeenCalledWith('proj-123', 'att-1');
  });

  it('maps ApiError status', async () => {
    mockDelete.mockRejectedValueOnce(new ApiError('forbidden', 403));
    const req = new NextRequest(
      'http://localhost/api/projects/proj-123/attachments/att-1',
      { method: 'DELETE' },
    );
    const res = await DELETE(req, params);
    expect(res.status).toBe(403);
  });
});

describe('POST /api/projects/[id]/attachments/[attachmentId]/confirm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns the activated attachment', async () => {
    mockConfirm.mockResolvedValueOnce({ id: 'att-1', status: 'active' });
    const req = new NextRequest(
      'http://localhost/api/projects/proj-123/attachments/att-1/confirm',
      { method: 'POST' },
    );

    const res = await POST(req, params);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: 'att-1', status: 'active' });
    expect(mockConfirm).toHaveBeenCalledWith('proj-123', 'att-1');
  });

  it('maps a missing object conflict', async () => {
    mockConfirm.mockRejectedValueOnce(new ApiError('object missing', 409));
    const req = new NextRequest(
      'http://localhost/api/projects/proj-123/attachments/att-1/confirm',
      { method: 'POST' },
    );
    const res = await POST(req, params);
    expect(res.status).toBe(409);
  });
});
