import { Invoice } from '../../domain/invoice.entity';
import type { AuditGateway } from '../ports/audit-gateway';
import {
  DOMAIN_EVENT_TYPES,
  type DomainEventPublisher,
} from '../ports/domain-event-publisher';
import type { InvoiceRepository } from '../ports/invoice.repository';
import type { TransactionManager } from '../ports/transaction-manager';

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
      const created = await this.invoiceRepository.create({
        tenantId: input.tenantId,
        amountCents: input.amountCents,
        currency: input.currency ?? 'usd',
        description: input.description ?? null,
        customerEmail: input.customerEmail ?? null,
      });

      await this.domainEventPublisher.publish({
        type: DOMAIN_EVENT_TYPES.INVOICE_CREATED,
        tenantId: input.tenantId,
        occurredAt: new Date().toISOString(),
        payload: {
          invoiceId: created.id,
          amountCents: created.amountCents,
          currency: created.currency,
        },
      });

      return created;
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
