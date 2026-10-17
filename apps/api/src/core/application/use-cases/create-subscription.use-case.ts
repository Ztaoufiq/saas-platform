import { Subscription } from '../../domain/subscription.entity';
import type { AuditGateway } from '../ports/audit-gateway';
import type { DomainEventPublisher } from '../ports/domain-event-publisher';
import type { LoggerPort } from '../ports/logger.port';
import type { SubscriptionRepository } from '../ports/subscription.repository';
import type { TransactionManager } from '../ports/transaction-manager';
import { publishRecordedEvents } from '../domain-events/publish-recorded-events';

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
        const entity = Subscription.subscribe({
          tenantId: input.tenantId,
          planId: input.planId,
          stripeCustomerId: input.stripeCustomerId ?? null,
        });

        const saved = await this.subscriptionRepository.save(entity);
        // The events are recorded on `entity` (the mutated instance); `save`
        // returns a freshly rehydrated instance whose event buffer is empty.
        await publishRecordedEvents(entity, this.domainEventPublisher);
        return saved;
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
