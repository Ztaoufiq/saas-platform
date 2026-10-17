import { Invoice } from '../../domain/invoice.entity';
import type { AuditGateway } from '../ports/audit-gateway';
import type { DomainEventPublisher } from '../ports/domain-event-publisher';
import type { InvoiceRepository } from '../ports/invoice.repository';
import type { TransactionManager } from '../ports/transaction-manager';
import { publishRecordedEvents } from '../domain-events/publish-recorded-events';

export class CreateInvoiceUseCase {
  constructor(
    private readonly invoiceRepository: InvoiceRepository,
    private readonly auditGateway: AuditGateway,
    private readonly domainEventPublisher: DomainEventPublisher,
    private readonly transactionManager: TransactionManager,
  ) {}

  async execute(input: {
    tenantId: string;
    actorId: string;
    amountCents: number;
    currency?: string;
    description?: string | null;
    customerEmail?: string | null;
  }): Promise<Invoice> {
    const invoice = await this.transactionManager.runInTransaction(async () => {
      const entity = Invoice.register({
        tenantId: input.tenantId,
        amountCents: input.amountCents,
        currency: input.currency ?? 'usd',
        description: input.description ?? null,
        customerEmail: input.customerEmail ?? null,
      });

      const saved = await this.invoiceRepository.save(entity);
      // The events are recorded on `entity` (the mutated instance); `save`
      // returns a freshly rehydrated instance whose event buffer is empty.
      await publishRecordedEvents(entity, this.domainEventPublisher);
      return saved;
    });

    // Audit is an asynchronous side effect (BullMQ queue) and stays outside the
    // SQL transaction.
    await this.auditGateway.emit({
      tenantId: input.tenantId,
      actorId: input.actorId,
      action: 'CREATE',
      resource: 'invoice',
      payload: { invoiceId: invoice.id, amountCents: invoice.amountCents },
    });

    return invoice;
  }
}
