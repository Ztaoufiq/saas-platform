import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { DomainError } from '../../core/errors/domain-error';
import { SearchIndexError } from '../../core/errors/search-index.error';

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

    // Infrastructure failures (Elasticsearch unavailable, window exceeded,
    // malformed remote document) are NOT business conflicts: 503 retries are
    // meaningful, 409 would make clients re-issue uselessly.
    if (exception instanceof SearchIndexError) {
      this.logger.error({
        message: 'Search index error',
        error: exception.code,
        method: request.method,
        url: request.url,
        correlationId,
        tenantId,
        err: exception,
      });
      response.status(HttpStatus.SERVICE_UNAVAILABLE).json({
        error: exception.code,
        message: 'Service de recherche indisponible',
      });
      return;
    }

    if (exception instanceof DomainError) {
      this.logger.warn({
        message: 'Domain error',
        error: exception.code,
        method: request.method,
        url: request.url,
        correlationId,
        tenantId,
      });
      response.status(HttpStatus.CONFLICT).json({
        error: exception.code,
        message: exception.message,
      });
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