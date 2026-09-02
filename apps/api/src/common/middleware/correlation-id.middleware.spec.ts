import type { Request, Response, NextFunction } from 'express';
import { AsyncLocalStorageCorrelationContext } from '../../infra/correlation/async-local-storage-correlation-context';
import {
  CORRELATION_ID_HEADER,
  CorrelationIdMiddleware,
} from './correlation-id.middleware';

describe('CorrelationIdMiddleware', () => {
  const correlationContext = new AsyncLocalStorageCorrelationContext();
  const middleware = new CorrelationIdMiddleware(correlationContext);

  it('generates a correlation ID when none is provided', () => {
    const req = { headers: {} } as unknown as Request;
    const res = { setHeader: jest.fn() } as unknown as Response;
    const next = jest.fn() as NextFunction;

    middleware.use(req, res, next);

    const reqRecord = req as unknown as Record<string, unknown>;
    expect(reqRecord['correlationId']).toBeDefined();
    expect(typeof reqRecord['correlationId']).toBe('string');
    expect(reqRecord['correlationId']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(res.setHeader).toHaveBeenCalledWith(
      CORRELATION_ID_HEADER,
      reqRecord['correlationId'],
    );
    expect(next).toHaveBeenCalled();
  });

  it('preserves an existing correlation ID from the request header', () => {
    const existingId = 'my-custom-id-12345';
    const req = {
      headers: { [CORRELATION_ID_HEADER]: existingId },
    } as unknown as Request;
    const res = { setHeader: jest.fn() } as unknown as Response;
    const next = jest.fn() as NextFunction;

    middleware.use(req, res, next);

    const reqRecord = req as unknown as Record<string, unknown>;
    expect(reqRecord['correlationId']).toBe(existingId);
    expect(res.setHeader).toHaveBeenCalledWith(
      CORRELATION_ID_HEADER,
      existingId,
    );
    expect(next).toHaveBeenCalled();
  });

  it('sets the correlation ID as response header', () => {
    const req = { headers: {} } as unknown as Request;
    const res = { setHeader: jest.fn() } as unknown as Response;
    const next = jest.fn() as NextFunction;

    middleware.use(req, res, next);

    expect(res.setHeader).toHaveBeenCalledTimes(1);
    expect(res.setHeader).toHaveBeenCalledWith(
      CORRELATION_ID_HEADER,
      expect.any(String),
    );
  });

  it('propagates the correlation ID into the request async context', () => {
    const req = { headers: {} } as unknown as Request;
    const res = { setHeader: jest.fn() } as unknown as Response;
    let capturedCorrelationId: string | undefined;
    const next = jest.fn(() => {
      capturedCorrelationId = correlationContext.getCorrelationId();
    }) as NextFunction;

    middleware.use(req, res, next);

    const reqRecord = req as unknown as Record<string, unknown>;
    expect(capturedCorrelationId).toBe(reqRecord['correlationId']);
  });

  it('propagates an incoming correlation ID without generating a new one', () => {
    const existingId = 'incoming-correlation';
    const req = {
      headers: { [CORRELATION_ID_HEADER]: existingId },
    } as unknown as Request;
    const res = { setHeader: jest.fn() } as unknown as Response;
    let capturedCorrelationId: string | undefined;
    const next = jest.fn(() => {
      capturedCorrelationId = correlationContext.getCorrelationId();
    }) as NextFunction;

    middleware.use(req, res, next);

    expect(capturedCorrelationId).toBe(existingId);
  });
});