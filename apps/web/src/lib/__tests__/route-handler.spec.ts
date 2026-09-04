import { describe, it, expect } from 'vitest';
import { ApiError } from '../api';
import { handleApiError } from '../route-handler';

describe('handleApiError', () => {
  it('returns 401 with "non authentifié" for ApiError 401', async () => {
    const res = handleApiError(new ApiError('Unauthorized', 401));
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe('non authentifié');
  });

  it('returns ApiError status and message for other ApiError', async () => {
    const res = handleApiError(new ApiError('Not found', 404));
    expect(res.status).toBe(404);
    const json = await res.json();
    expect(json.error).toBe('Not found');
  });

  it('returns 500 with "Erreur interne du serveur" for unknown error', async () => {
    const res = handleApiError(new Error('boom'));
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.error).toBe('Erreur interne du serveur');
  });
});
