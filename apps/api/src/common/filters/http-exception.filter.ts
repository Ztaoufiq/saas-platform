import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  DomainError,
  ForbiddenError,
  InvalidRefreshTokenError,
  NotFoundError,
} from '../../core/errors/domain-error';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request>();
    const response = ctx.getResponse<Response>();
    const correlationId = (request as unknown as Record<string, unknown>)[
      'correlationId'
    ] as string | undefined;
    const tenantId = request.headers['x-tenant-id'] as string | undefined;

    if (exception instanceof DomainError) {
      const status =
        exception instanceof NotFoundError
          ? HttpStatus.NOT_FOUND
          : exception instanceof ForbiddenError
            ? HttpStatus.FORBIDDEN
            : exception instanceof InvalidRefreshTokenError
              ? HttpStatus.UNAUTHORIZED
              : HttpStatus.CONFLICT;
      this.logger.warn({
        message: 'Domain error',
        error: exception.code,
        statusCode: status,
        method: request.method,
        url: request.url,
        correlationId,
        tenantId,
      });
      response.status(status).json({
        error: exception.code,
        message: exception.message,
      });
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      this.logger.warn({
        message: 'HTTP exception',
        statusCode: status,
        method: request.method,
        url: request.url,
        correlationId,
        tenantId,
      });
      response.status(status).json(exception.getResponse());
      return;
    }

    this.logger.error({
      message: 'Unhandled error',
      method: request.method,
      url: request.url,
      correlationId,
      tenantId,
      err: exception as Error,
    });
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      error: 'INTERNAL_SERVER_ERROR',
      message: 'Une erreur inattendue est survenue',
    });
  }
}
