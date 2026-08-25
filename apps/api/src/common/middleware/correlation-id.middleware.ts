import { Injectable, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';

export const CORRELATION_ID_HEADER = 'x-correlation-id';

@Injectable()
export class CorrelationIdMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const correlationId =
      (req.headers[CORRELATION_ID_HEADER] as string | undefined) ??
      randomUUID();

    // Express Request is not indexable; cast through unknown to attach custom prop.
    (req as unknown as Record<string, unknown>)['correlationId'] = correlationId;

    res.setHeader(CORRELATION_ID_HEADER, correlationId);

    next();
  }
}
