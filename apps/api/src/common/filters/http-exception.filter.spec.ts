import { HttpStatus } from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import { DomainError } from '../../core/errors/domain-error';
import { SubscriptionNotFoundError } from '../../core/errors/subscription-not-found.error';
import { HttpExceptionFilter } from './http-exception.filter';

describe('HttpExceptionFilter', () => {
  const filter = new HttpExceptionFilter();

  function createHost() {
    const response = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
    const host = {
      switchToHttp: () => ({
        getRequest: () => ({ method: 'POST', url: '/billing', headers: {} }),
        getResponse: () => response,
      }),
    } as unknown as ArgumentsHost;
    return { host, response };
  }

  it('maps a SubscriptionNotFoundError to 404 with the SUBSCRIPTION.NOT_FOUND code', () => {
    const { host, response } = createHost();

    filter.catch(new SubscriptionNotFoundError('sub-1'), host);

    expect(response.status).toHaveBeenCalledWith(HttpStatus.NOT_FOUND);
    expect(response.json).toHaveBeenCalledWith({
      error: 'SUBSCRIPTION.NOT_FOUND',
      message: 'SUBSCRIPTION introuvable : sub-1',
    });
  });

  it('maps a plain DomainError to 409 CONFLICT', () => {
    const { host, response } = createHost();

    filter.catch(new DomainError('boom', 'SUBSCRIPTION.INVALID'), host);

    expect(response.status).toHaveBeenCalledWith(HttpStatus.CONFLICT);
    expect(response.json).toHaveBeenCalledWith({
      error: 'SUBSCRIPTION.INVALID',
      message: 'boom',
    });
  });
});
