import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';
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
    const response = ctx.getResponse<Response>();

    if (exception instanceof DomainError) {
      const status =
        exception instanceof NotFoundError
          ? HttpStatus.NOT_FOUND
          : exception instanceof ForbiddenError
            ? HttpStatus.FORBIDDEN
            : exception instanceof InvalidRefreshTokenError
              ? HttpStatus.UNAUTHORIZED
              : HttpStatus.CONFLICT;
      response.status(status).json({
        error: exception.code,
        message: exception.message,
      });
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      response.status(status).json(body);
      return;
    }

    this.logger.error('Erreur non gérée', exception as Error);
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      error: 'INTERNAL_SERVER_ERROR',
      message: 'Une erreur inattendue est survenue',
    });
  }
}
