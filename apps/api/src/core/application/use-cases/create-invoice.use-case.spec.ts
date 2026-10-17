import { Invoice } from '../../../core/domain/invoice.entity';
import { AuditGateway } from '../../../core/application/ports/audit-gateway';
import { DomainEventPublisher } from '../../../core/application/ports/domain-event-publisher';
import { InvoiceRepository } from '../../../core/application/ports/invoice.repository';
import type { TransactionManager } from '../../../core/application/ports/transaction-manager';
import { CreateInvoiceUseCase } from './create-invoice.use-case';

describe('CreateInvoiceUseCase', () => {
  const invoiceRepository: InvoiceRepository = {
    findById: jest.fn(),
    findByStripeId: jest.fn(),
    list: jest.fn(),
    save: jest.fn(),
  };

  const auditGateway: AuditGateway = {
    emit: jest.fn(),
  };

  const domainEventPublisher: DomainEventPublisher = {
    publish: jest.fn(),
  };

  const transactionManager: TransactionManager = {
    runInTransaction: jest.fn((fn) => fn({})),
  };

  const useCase = new CreateInvoiceUseCase(
    invoiceRepository,
    auditGateway,
    domainEventPublisher,
    transactionManager,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    (invoiceRepository.save as jest.Mock).mockImplementation(async (e) => e);
  });

  it('saves the aggregate and flushes invoice.created inside the transaction', async () => {
    const result = await useCase.execute({
      tenantId: 'tenant-1',
      actorId: 'user-1',
      amountCents: 2999,
      currency: 'USD',
      description: 'Pro plan',
      customerEmail: 'customer@test.com',
    });

    expect(result.amountCents).toBe(2999);
    expect(result.currency).toBe('usd');
    expect(transactionManager.runInTransaction).toHaveBeenCalledTimes(1);

    const saved = (invoiceRepository.save as jest.Mock).mock.calls[0][0] as Invoice;
    expect(saved).toBeInstanceOf(Invoice);
    expect(saved).toMatchObject({
      tenantId: 'tenant-1',
      amountCents: 2999,
      currency: 'usd',
      description: 'Pro plan',
      customerEmail: 'customer@test.com',
    });

    expect(domainEventPublisher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'invoice.created',
        tenantId: 'tenant-1',
        payload: {
          invoiceId: saved.id,
          amountCents: 2999,
          currency: 'usd',
        },
      }),
    );
    expect(auditGateway.emit).toHaveBeenCalledWith({
      tenantId: 'tenant-1',
      actorId: 'user-1',
      action: 'CREATE',
      resource: 'invoice',
      payload: { invoiceId: saved.id, amountCents: 2999 },
    });
  });

  it('saves before publishing the event', async () => {
    await useCase.execute({
      tenantId: 'tenant-1',
      actorId: 'user-1',
      amountCents: 1000,
    });

    const saveOrder = (invoiceRepository.save as jest.Mock).mock
      .invocationCallOrder[0]!;
    const publishOrder = (domainEventPublisher.publish as jest.Mock).mock
      .invocationCallOrder[0]!;
    expect(saveOrder).toBeLessThan(publishOrder);
  });

  it('creates an invoice with default currency', async () => {
    await useCase.execute({
      tenantId: 'tenant-1',
      actorId: 'user-1',
      amountCents: 1000,
    });

    const saved = (invoiceRepository.save as jest.Mock).mock.calls[0][0] as Invoice;
    expect(saved.currency).toBe('usd');
  });

  it('flushes the events recorded on the mutated aggregate, not the value returned by save', async () => {
    // A rehydrated instance has an empty event buffer: if the use case flushed
    // `saved` instead of the mutated `entity`, no event would be published.
    const rehydrated = Invoice.create({
      id: 'inv-persisted',
      tenantId: 'tenant-1',
      amountCents: 2999,
      version: 1,
    });
    (invoiceRepository.save as jest.Mock).mockResolvedValue(rehydrated);

    await useCase.execute({
      tenantId: 'tenant-1',
      actorId: 'user-1',
      amountCents: 2999,
    });

    expect(rehydrated.pullDomainEvents()).toHaveLength(0);
    expect(domainEventPublisher.publish).toHaveBeenCalledTimes(1);
    expect(domainEventPublisher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'invoice.created',
        tenantId: 'tenant-1',
      }),
    );
  });

  it('re-throws when repository.save fails and never publishes the event', async () => {
    const boom = new Error('db down');
    (invoiceRepository.save as jest.Mock).mockRejectedValue(boom);

    await expect(
      useCase.execute({
        tenantId: 'tenant-1',
        actorId: 'user-1',
        amountCents: 1000,
      }),
    ).rejects.toBe(boom);

    expect(domainEventPublisher.publish).not.toHaveBeenCalled();
    expect(auditGateway.emit).not.toHaveBeenCalled();
  });
});
