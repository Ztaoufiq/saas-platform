import type { SubscriptionCreatedPayload } from '@saas/shared';
import { Subscription } from '../../domain/subscription.entity';
import type { AuditGateway } from '../ports/audit-gateway';
import {
  DOMAIN_EVENT_TYPES,
  type DomainEventPublisher,
} from '../ports/domain-event-publisher';
import type { LoggerPort } from '../ports/logger.port';
import type { SubscriptionRepository } from '../ports/subscription.repository';
import type { TransactionManager } from '../ports/transaction-manager';

export class CreateSubscriptionUseCase {
  constructor(
    private readonly subscriptionRepository: SubscriptionRepository,
    private readonly domainEventPublisher: DomainEventPublisher,
    private readonly auditGateway: AuditGateway,
    private readonly transactionManager: TransactionManager,
    private readonly logger: LoggerPort,
  ) {}

  async execute(input: {
    tenantId: string;
    actorId: string;
    stripeCustomerId?: string | null;
    planId: string;
  }): Promise<Subscription> {
    const subscription = await this.transactionManager.runInTransaction(
      async () => {
        const created = await this.subscriptionRepository.create({
          tenantId: input.tenantId,
          planId: input.planId,
          stripeCustomerId: input.stripeCustomerId ?? null,
        });

        const payload: SubscriptionCreatedPayload = {
          subscriptionId: created.id,
          planId: created.planId,
          status: created.status,
        };

        await this.domainEventPublisher.publish({
          type: DOMAIN_EVENT_TYPES.SUBSCRIPTION_CREATED,
          tenantId: input.tenantId,
          occurredAt: new Date().toISOString(),
          payload: payload as unknown as Record<string, unknown>,
        });

        return created;
      },
    );

    // Audit is an asynchronous side effect (BullMQ queue) and stays outside the
    // SQL transaction.
    await this.auditGateway.emit({
      tenantId: input.tenantId,
      actorId: input.actorId,
      action: 'CREATE',
      resource: 'subscription',
      payload: { subscriptionId: subscription.id, planId: subscription.planId },
    });

    this.logger.log({
      message: 'Subscription created',
      subscriptionId: subscription.id,
      tenantId: subscription.tenantId,
    });

    return subscription;
  }
}
