import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MAX_OBJECT_SIZE_BYTES } from '@saas/shared';

const mockApiFetch = vi.fn();

vi.mock('../api', () => ({
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));

import {
  confirmProjectAttachment,
  createProjectAttachment,
  deleteProjectAttachment,
  listProjectAttachments,
} from '../project-attachments';

const CHECKSUM = 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=';

describe('project attachments client', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('re-exports the shared maximum object size', () => {
    expect(MAX_OBJECT_SIZE_BYTES).toBe(25 * 1024 * 1024);
  });

  it('creates an attachment with POST and the validated payload', async () => {
    const input = {
      fileName: 'report.pdf',
      contentType: 'application/pdf',
      contentLength: 1234,
      checksumSha256: CHECKSUM,
    };
    mockApiFetch.mockResolvedValueOnce({ attachment: {}, upload: {} });

    await createProjectAttachment('proj-123', input);

    expect(mockApiFetch).toHaveBeenCalledWith(
      '/projects/proj-123/attachments',
      { method: 'POST', body: JSON.stringify(input) },
    );
  });

  it('lists attachments with query params and cursor', async () => {
    mockApiFetch.mockResolvedValueOnce({ items: [], nextCursor: null });

    await listProjectAttachments('proj-123', { limit: 10, cursor: 'abc' });

    expect(mockApiFetch).toHaveBeenCalledWith(
      '/projects/proj-123/attachments?limit=10&cursor=abc',
    );
  });

  it('lists attachments without a query string by default', async () => {
    mockApiFetch.mockResolvedValueOnce({ items: [], nextCursor: null });

    await listProjectAttachments('proj-123');

    expect(mockApiFetch).toHaveBeenCalledWith(
      '/projects/proj-123/attachments',
    );
  });

  it('confirms an upload with POST', async () => {
    mockApiFetch.mockResolvedValueOnce({ id: 'att-1' });

    await confirmProjectAttachment('proj-123', 'att-1');

    expect(mockApiFetch).toHaveBeenCalledWith(
      '/projects/proj-123/attachments/att-1/confirm',
      { method: 'POST' },
    );
  });

  it('deletes an attachment with DELETE', async () => {
    mockApiFetch.mockResolvedValueOnce(undefined);

    await deleteProjectAttachment('proj-123', 'att-1');

    expect(mockApiFetch).toHaveBeenCalledWith(
      '/projects/proj-123/attachments/att-1',
      { method: 'DELETE' },
    );
  });
});
