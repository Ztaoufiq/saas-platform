import { Inject, Injectable, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import {
  CORRELATION_CONTEXT,
  type CorrelationContext,
} from '../../core/application/ports/correlation-context';

export const CORRELATION_ID_HEADER = 'x-correlation-id';

@Injectable()
export class CorrelationIdMiddleware implements NestMiddleware {
  constructor(
    @Inject(CORRELATION_CONTEXT)
    private readonly correlationContext: CorrelationContext,
  ) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const correlationId =
      (req.headers[CORRELATION_ID_HEADER] as string | undefined) ??
      randomUUID();

    // Express Request is not indexable; cast through unknown to attach custom prop.
    (req as unknown as Record<string, unknown>)['correlationId'] = correlationId;

    res.setHeader(CORRELATION_ID_HEADER, correlationId);

    // Propagate the ID into the request async context so use cases and queue
    // adapters attach it to the jobs they enqueue.
    void this.correlationContext.runWithCorrelationId(
      correlationId,
      async () => {
        next();
      },
    );
  }
}
