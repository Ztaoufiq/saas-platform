import { Invoice, InvoiceStatus } from '../../../core/domain/invoice.entity';
import { AuditGateway } from '../../../core/application/ports/audit-gateway';
import { DomainEventPublisher } from '../../../core/application/ports/domain-event-publisher';
import { InvoiceRepository } from '../../../core/application/ports/invoice.repository';
import { CreateInvoiceUseCase } from './create-invoice.use-case';

describe('CreateInvoiceUseCase', () => {
  const invoiceRepository: InvoiceRepository = {
    findById: jest.fn(),
    findByStripeId: jest.fn(),
    list: jest.fn(),
    create: jest.fn(),
    updateStatus: jest.fn(),
  };

  const auditGateway: AuditGateway = {
    emit: jest.fn(),
  };

  const domainEventPublisher: DomainEventPublisher = {
    publish: jest.fn(),
  };

  const useCase = new CreateInvoiceUseCase(
    invoiceRepository,
    auditGateway,
    domainEventPublisher,
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('creates an invoice and emits audit + event', async () => {
    const created = Invoice.create({
      id: 'inv-1',
      tenantId: 'tenant-1',
      amountCents: 2999,
      currency: 'usd',
      status: InvoiceStatus.DRAFT,
    });
    (invoiceRepository.create as jest.Mock).mockResolvedValue(created);

    const result = await useCase.execute({
      tenantId: 'tenant-1',
      actorId: 'user-1',
      amountCents: 2999,
      currency: 'usd',
      description: 'Pro plan',
      customerEmail: 'customer@test.com',
    });

    expect(result.id).toBe('inv-1');
    expect(result.amountCents).toBe(2999);
    expect(invoiceRepository.create).toHaveBeenCalledWith({
      tenantId: 'tenant-1',
      amountCents: 2999,
      currency: 'usd',
      description: 'Pro plan',
      customerEmail: 'customer@test.com',
    });
    expect(auditGateway.emit).toHaveBeenCalledWith({
      tenantId: 'tenant-1',
      actorId: 'user-1',
      action: 'CREATE',
      resource: 'invoice',
      payload: { invoiceId: 'inv-1', amountCents: 2999 },
    });
    expect(domainEventPublisher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'invoice.created',
        tenantId: 'tenant-1',
      }),
    );
  });

  it('creates an invoice with default currency', async () => {
    const created = Invoice.create({
      id: 'inv-2',
      tenantId: 'tenant-1',
      amountCents: 1000,
    });
    (invoiceRepository.create as jest.Mock).mockResolvedValue(created);

    await useCase.execute({
      tenantId: 'tenant-1',
      actorId: 'user-1',
      amountCents: 1000,
    });

    expect(invoiceRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ currency: 'usd' }),
    );
  });
});
