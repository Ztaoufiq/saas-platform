import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import { AUDIT_GATEWAY } from '../../core/application/ports/audit-gateway';
import type { AuditGateway } from '../../core/application/ports/audit-gateway';
import { DOMAIN_EVENT_PUBLISHER } from '../../core/application/ports/domain-event-publisher';
import type { DomainEventPublisher } from '../../core/application/ports/domain-event-publisher';
import { INVOICE_REPOSITORY } from '../../core/application/ports/invoice.repository';
import type { InvoiceRepository } from '../../core/application/ports/invoice.repository';
import { LOGGER_PORT } from '../../core/application/ports/logger.port';
import type { LoggerPort } from '../../core/application/ports/logger.port';
import { PAYMENT_GATEWAY } from '../../core/application/ports/payment-gateway';
import type { PaymentGateway } from '../../core/application/ports/payment-gateway';
import { SUBSCRIPTION_REPOSITORY } from '../../core/application/ports/subscription.repository';
import type { SubscriptionRepository } from '../../core/application/ports/subscription.repository';
import { TRANSACTION_MANAGER } from '../../core/application/ports/transaction-manager';
import type { TransactionManager } from '../../core/application/ports/transaction-manager';
import { CreateInvoiceUseCase } from '../../core/application/use-cases/create-invoice.use-case';
import { CreateSubscriptionUseCase } from '../../core/application/use-cases/create-subscription.use-case';
import { GetInvoiceUseCase } from '../../core/application/use-cases/get-invoice.use-case';
import { HandleStripeWebhookUseCase } from '../../core/application/use-cases/handle-stripe-webhook.use-case';
import { ListInvoicesUseCase } from '../../core/application/use-cases/list-invoices.use-case';
import { NestJsLoggerAdapter } from '../../infra/logger/nestjs-logger.adapter';
import { QueueModule } from '../../infra/queue/queue.module';
import { BillingController } from './billing.controller';
import {
  StripePaymentGateway,
  STRIPE_CLIENT,
} from '../../infra/payment/stripe-payment.gateway';

@Module({
  imports: [QueueModule],
  controllers: [BillingController],
  providers: [
    {
      provide: LOGGER_PORT,
      useClass: NestJsLoggerAdapter,
    },
    {
      provide: STRIPE_CLIENT,
      useFactory: (config: ConfigService) => {
        const secretKey = config.get<string>('stripe.secretKey', '');
        if (!secretKey) {
          // Return a placeholder — PaymentGateway methods will throw
          // if Stripe is actually called without configuration.
          return null;
        }
        return new Stripe(secretKey, { apiVersion: '2026-07-29.dahlia' });
      },
      inject: [ConfigService],
    },
    {
      provide: PAYMENT_GATEWAY,
      useClass: StripePaymentGateway,
    },
    {
      provide: CreateInvoiceUseCase,
      useFactory: (
        repo: InvoiceRepository,
        audit: AuditGateway,
        events: DomainEventPublisher,
        tx: TransactionManager,
      ) => new CreateInvoiceUseCase(repo, audit, events, tx),
      inject: [
        INVOICE_REPOSITORY,
        AUDIT_GATEWAY,
        DOMAIN_EVENT_PUBLISHER,
        TRANSACTION_MANAGER,
      ],
    },
    {
      provide: CreateSubscriptionUseCase,
      useFactory: (
        repo: SubscriptionRepository,
        events: DomainEventPublisher,
        audit: AuditGateway,
        tx: TransactionManager,
        logger: LoggerPort,
      ) =>
        new CreateSubscriptionUseCase(
          repo,
          events,
          audit,
          tx,
          logger,
        ),
      inject: [
        SUBSCRIPTION_REPOSITORY,
        DOMAIN_EVENT_PUBLISHER,
        AUDIT_GATEWAY,
        TRANSACTION_MANAGER,
        LOGGER_PORT,
      ],
    },
    {
      provide: ListInvoicesUseCase,
      useFactory: (repo: InvoiceRepository) => new ListInvoicesUseCase(repo),
      inject: [INVOICE_REPOSITORY],
    },
    {
      provide: GetInvoiceUseCase,
      useFactory: (repo: InvoiceRepository) => new GetInvoiceUseCase(repo),
      inject: [INVOICE_REPOSITORY],
    },
    {
      provide: HandleStripeWebhookUseCase,
      useFactory: (
        gateway: PaymentGateway,
        invoiceRepo: InvoiceRepository,
        subRepo: SubscriptionRepository,
        events: DomainEventPublisher,
        logger: LoggerPort,
        tx: TransactionManager,
      ) =>
        new HandleStripeWebhookUseCase(
          gateway,
          invoiceRepo,
          subRepo,
          events,
          logger,
          tx,
        ),
      inject: [
        PAYMENT_GATEWAY,
        INVOICE_REPOSITORY,
        SUBSCRIPTION_REPOSITORY,
        DOMAIN_EVENT_PUBLISHER,
        LOGGER_PORT,
        TRANSACTION_MANAGER,
      ],
    },
  ],
})
export class BillingModule {}
