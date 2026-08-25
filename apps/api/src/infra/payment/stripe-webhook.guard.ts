import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
} from '@nestjs/common';
import type { Request } from 'express';

/**
 * Guard that validates Stripe webhook signatures.
 *
 * Unlike JwtAuthGuard, this guard does NOT use JWT authentication.
 * Stripe webhooks are authenticated via HMAC signature verification.
 * The raw body is required for signature verification, so this guard
 * must be used with `rawBody: true` in the body parser config.
 */
@Injectable()
export class StripeWebhookGuard implements CanActivate {
  private readonly logger = new Logger(StripeWebhookGuard.name);

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const signature = request.headers['stripe-signature'];

    if (!signature) {
      this.logger.warn({
        message: 'Stripe webhook missing signature header',
        url: request.url,
      });
      return false;
    }

    // The actual signature verification happens in the use case
    // via PaymentGateway.verifyWebhook(). This guard only ensures
    // the signature header is present.
    return true;
  }
}
