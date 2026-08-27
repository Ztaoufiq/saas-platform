import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'node:crypto';

const WEBHOOK_SECRET_HEADERS = ['x-webhook-secret', 'x-n8n-secret'] as const;

@Injectable()
export class N8nWebhookGuard implements CanActivate {
  private readonly logger = new Logger(N8nWebhookGuard.name);

  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();

    const expected = this.config.get<string>('n8n.webhookSecret', '');

    if (!expected) {
      // Fail-closed in production: an unconfigured secret must never open
      // the webhook. Dev/test stays permissive to keep local flows working.
      if (process.env.NODE_ENV === 'production') {
        this.logger.error({
          message: 'n8n webhook secret not configured, rejecting request',
        });
        return false;
      }
      return true;
    }

    const secret = this.extractSecret(request.headers);
    if (!secret) {
      this.logger.warn({
        message: 'Missing or malformed n8n webhook secret header',
        ip: request.ip,
      });
      return false;
    }

    if (!this.matches(secret, expected)) {
      this.logger.warn({
        message: 'Invalid n8n webhook secret',
        ip: request.ip,
      });
      return false;
    }

    return true;
  }

  private extractSecret(headers: Record<string, unknown>): string | null {
    for (const header of WEBHOOK_SECRET_HEADERS) {
      const value = headers[header];
      if (value === undefined) {
        continue;
      }
      // Reject array or non-string values (e.g. duplicate headers): the
      // comparison below is only defined for single string values.
      if (typeof value !== 'string' || value.length === 0) {
        return null;
      }
      return value;
    }
    return null;
  }

  private matches(secret: string, expected: string): boolean {
    const secretBuffer = Buffer.from(secret, 'utf8');
    const expectedBuffer = Buffer.from(expected, 'utf8');
    if (secretBuffer.length !== expectedBuffer.length) {
      return false;
    }
    return timingSafeEqual(secretBuffer, expectedBuffer);
  }
}