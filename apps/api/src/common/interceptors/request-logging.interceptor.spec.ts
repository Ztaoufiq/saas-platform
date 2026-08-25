import { Logger } from '@nestjs/common';
import { ExecutionContext, CallHandler } from '@nestjs/common';
import { of } from 'rxjs';
import { RequestLoggingInterceptor } from './request-logging.interceptor';

describe('RequestLoggingInterceptor', () => {
  const interceptor = new RequestLoggingInterceptor();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  function createContext(
    overrides: {
      method?: string;
      url?: string;
      correlationId?: string;
      userId?: string;
      tenantId?: string;
      statusCode?: number;
    } = {},
  ): ExecutionContext {
    const req = {
      method: overrides.method ?? 'GET',
      url: overrides.url ?? '/api/v1/health',
      headers: {
        'x-tenant-id': overrides.tenantId ?? 'tenant-1',
      },
      correlationId: overrides.correlationId,
      user: overrides.userId ? { id: overrides.userId } : undefined,
    };

    const res = {
      statusCode: overrides.statusCode ?? 200,
    };

    return {
      switchToHttp: () => ({
        getRequest: () => req,
        getResponse: () => res,
      }),
    } as unknown as ExecutionContext;
  }

  function createCallHandler(): CallHandler {
    return {
      handle: () => of(null),
    };
  }

  it('logs method, url, statusCode, and duration', () => {
    const loggerSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);

    const context = createContext({ method: 'POST', url: '/api/v1/users' });

    interceptor.intercept(context, createCallHandler()).subscribe();

    expect(loggerSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'POST',
        url: '/api/v1/users',
        statusCode: 200,
        duration: expect.any(Number),
      }),
    );
    loggerSpy.mockRestore();
  });

  it('includes correlationId when present on the request', () => {
    const loggerSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);

    const context = createContext({
      correlationId: 'corr-abc-123',
    });

    interceptor.intercept(context, createCallHandler()).subscribe();

    expect(loggerSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        correlationId: 'corr-abc-123',
      }),
    );
    loggerSpy.mockRestore();
  });

  it('includes tenantId from headers', () => {
    const loggerSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);

    const context = createContext({
      tenantId: 'tenant-42',
    });

    interceptor.intercept(context, createCallHandler()).subscribe();

    expect(loggerSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant-42',
      }),
    );
    loggerSpy.mockRestore();
  });

  it('includes userId when authenticated', () => {
    const loggerSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);

    const context = createContext({
      userId: 'user-99',
    });

    interceptor.intercept(context, createCallHandler()).subscribe();

    expect(loggerSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-99',
      }),
    );
    loggerSpy.mockRestore();
  });
});
