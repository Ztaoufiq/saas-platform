import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import type { Request, Response } from 'express';

@Injectable()
export class RequestLoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    const response = context.switchToHttp().getResponse<Response>();
    const { method, url } = request;
    const reqAsRecord = request as unknown as Record<string, unknown>;
    const correlationId = reqAsRecord['correlationId'] as string | undefined;
    const user = reqAsRecord['user'] as { id?: string } | undefined;
    const userId = user?.id;
    const tenantId = request.headers['x-tenant-id'] as string | undefined;
    const startTime = Date.now();

    return next.handle().pipe(
      tap(() => {
        const duration = Date.now() - startTime;
        const statusCode = response.statusCode;

        this.logger.log({
          message: `${method} ${url}`,
          method,
          url,
          statusCode,
          duration,
          correlationId,
          userId,
          tenantId,
        });
      }),
    );
  }
}
