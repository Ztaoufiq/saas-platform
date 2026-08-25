import { Injectable, Logger } from '@nestjs/common';
import { LoggerPort } from '../../core/application/ports/logger.port';

@Injectable()
export class NestJsLoggerAdapter implements LoggerPort {
  private readonly logger = new Logger(NestJsLoggerAdapter.name);

  log(messageOrContext: string | Record<string, unknown>): void {
    if (typeof messageOrContext === 'string') {
      this.logger.log(messageOrContext);
    } else {
      this.logger.log(messageOrContext);
    }
  }

  warn(messageOrContext: string | Record<string, unknown>): void {
    if (typeof messageOrContext === 'string') {
      this.logger.warn(messageOrContext);
    } else {
      this.logger.warn(messageOrContext);
    }
  }

  error(messageOrContext: string | Record<string, unknown>): void {
    if (typeof messageOrContext === 'string') {
      this.logger.error(messageOrContext);
    } else {
      this.logger.error(messageOrContext);
    }
  }
}
