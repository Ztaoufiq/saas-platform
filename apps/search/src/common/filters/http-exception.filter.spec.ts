import { HttpException, HttpStatus } from '@nestjs/common';
import { DomainError } from '../../core/errors/domain-error';
import { SearchIndexError } from '../../core/errors/search-index.error';
import { HttpExceptionFilter } from './http-exception.filter';

describe('HttpExceptionFilter', () => {
  const filter = new HttpExceptionFilter();

  function createHost() {
    const status = jest.fn().mockReturnValue({ json: jest.fn() });
    const host = {
      switchToHttp: () => ({
        getRequest: () => ({ headers: { 'x-tenant-id': 'tenant-a' } }),
        getResponse: () => ({ status }),
      }),
    };
    return { host, status } as unknown as {
      host: Parameters<HttpExceptionFilter['catch']>[1];
      status: ReturnType<typeof jest.fn>;
    };
  }

  it('passes HttpException responses through with their own status', () => {
    const { host, status } = createHost();
    filter.catch(new HttpException('oops', HttpStatus.BAD_REQUEST), host);

    expect(status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
  });

  it('maps a DomainError to 409 Conflict with code + message', () => {
    const { host, status } = createHost();
    filter.catch(new DomainError('query trop courte', 'SEARCH.INVALID_QUERY'), host);

    expect(status).toHaveBeenCalledWith(HttpStatus.CONFLICT);
    expect(status.mock.results[0]?.value.json).toHaveBeenCalledWith({
      error: 'SEARCH.INVALID_QUERY',
      message: 'query trop courte',
    });
  });

  it('maps a SearchIndexError to 503 Service Unavailable (infra, not business)', () => {
    const { host, status } = createHost();
    filter.catch(new SearchIndexError('elasticsearch refused connection'), host);

    expect(status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(status.mock.results[0]?.value.json).toHaveBeenCalledWith({
      error: 'SEARCH_INDEX.ERROR',
      message: 'Service de recherche indisponible',
    });
  });

  it('maps any unknown error to 500 without leaking internals', () => {
    const { host, status } = createHost();
    filter.catch(new Error('boom'), host);

    expect(status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(status.mock.results[0]?.value.json).toHaveBeenCalledWith({
      error: 'INTERNAL_SERVER_ERROR',
      message: 'Une erreur inattendue est survenue',
    });
  });
});