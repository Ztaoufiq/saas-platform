import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConflictError } from '../../../core/errors/domain-error';
import { InvoiceNotFoundError } from '../../../core/errors/invoice-not-found.error';
import type {
  FindInvoiceByStripeIdParams,
  FindInvoiceParams,
  InvoiceRepository,
} from '../../../core/application/ports/invoice.repository';
import type {
  CursorPage,
  CursorParams,
} from '../../../core/application/ports/pagination';
import { Invoice, InvoiceStatus } from '../../../core/domain/invoice.entity';
import { decodeCursor, encodeCursor } from './cursor';
import { InvoiceEntity, InvoiceStatusColumn } from './invoice.entity';
import { TransactionContextStorage } from './transaction-context';

const STATUS_TO_COLUMN: Record<InvoiceStatus, InvoiceStatusColumn> = {
  [InvoiceStatus.DRAFT]: InvoiceStatusColumn.DRAFT,
  [InvoiceStatus.PENDING]: InvoiceStatusColumn.PENDING,
  [InvoiceStatus.PAID]: InvoiceStatusColumn.PAID,
  [InvoiceStatus.FAILED]: InvoiceStatusColumn.FAILED,
  [InvoiceStatus.CANCELLED]: InvoiceStatusColumn.CANCELLED,
};

const COLUMN_TO_STATUS: Record<InvoiceStatusColumn, InvoiceStatus> = {
  [InvoiceStatusColumn.DRAFT]: InvoiceStatus.DRAFT,
  [InvoiceStatusColumn.PENDING]: InvoiceStatus.PENDING,
  [InvoiceStatusColumn.PAID]: InvoiceStatus.PAID,
  [InvoiceStatusColumn.FAILED]: InvoiceStatus.FAILED,
  [InvoiceStatusColumn.CANCELLED]: InvoiceStatus.CANCELLED,
};

@Injectable()
export class TypeOrmInvoiceRepository implements InvoiceRepository {
  constructor(
    @InjectRepository(InvoiceEntity)
    private readonly repo: Repository<InvoiceEntity>,
    @Inject(TransactionContextStorage)
    private readonly context: TransactionContextStorage,
  ) {}

  private manager(): Repository<InvoiceEntity> {
    const active = this.context.getActiveManager();
    return active ? active.getRepository(InvoiceEntity) : this.repo;
  }

  async findById(params: FindInvoiceParams): Promise<Invoice | null> {
    const row = await this.manager().findOne({
      where: { id: params.id, tenantId: params.tenantId },
    });
    return row ? this.toDomain(row) : null;
  }

  async findByStripeId(
    params: FindInvoiceByStripeIdParams,
  ): Promise<Invoice | null> {
    const row = await this.manager().findOne({
      where: { stripeInvoiceId: params.stripeInvoiceId },
    });
    return row ? this.toDomain(row) : null;
  }

  async list(params: CursorParams): Promise<CursorPage<Invoice>> {
    const manager = this.manager();
    const qb = manager
      .createQueryBuilder('invoice')
      .where('invoice.tenantId = :tenantId', { tenantId: params.tenantId })
      .orderBy('invoice.createdAt', 'DESC')
      .addOrderBy('invoice.id', 'DESC')
      .take(params.limit + 1);

    if (params.cursor) {
      const cursor = decodeCursor(params.cursor);
      qb.andWhere(
        '(invoice.createdAt < :cursorCreatedAt OR (invoice.createdAt = :cursorCreatedAt AND invoice.id < :cursorId))',
        {
          cursorCreatedAt: cursor.createdAt,
          cursorId: cursor.id,
        },
      );
    }

    const rows = await qb.getMany();
    const hasMore = rows.length > params.limit;
    const pageRows = hasMore ? rows.slice(0, params.limit) : rows;

    const last = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && last
        ? encodeCursor({ createdAt: last.createdAt.toISOString(), id: last.id })
        : null;

    return {
      items: pageRows.map((row) => this.toDomain(row)),
      nextCursor,
    };
  }

  async save(invoice: Invoice): Promise<Invoice> {
    const manager = this.manager();

    if (invoice.version === 0) {
      await manager.insert({
        id: invoice.id,
        tenantId: invoice.tenantId,
        stripeInvoiceId: invoice.stripeInvoiceId,
        amountCents: invoice.amountCents,
        currency: invoice.currency,
        status: STATUS_TO_COLUMN[invoice.status],
        description: invoice.description,
        customerEmail: invoice.customerEmail,
        paidAt: invoice.paidAt,
        version: 1,
        createdAt: invoice.createdAt,
        updatedAt: invoice.updatedAt,
      });
    } else {
      const result = await manager.update(
        {
          id: invoice.id,
          tenantId: invoice.tenantId,
          version: invoice.version,
        },
        {
          stripeInvoiceId: invoice.stripeInvoiceId,
          status: STATUS_TO_COLUMN[invoice.status],
          paidAt: invoice.paidAt,
          version: invoice.version + 1,
          updatedAt: invoice.updatedAt,
        },
      );

      // `affected === 0` means the (id, tenantId, version) tuple did not
      // match: an optimistic-lock conflict, or a row that is not visible in
      // this tenant. We fail closed and never leak existence.
      if (result.affected === 0) {
        throw new ConflictError('INVOICE', 'modification concurrente détectée');
      }
    }

    const saved = await manager.findOne({
      where: { id: invoice.id, tenantId: invoice.tenantId },
    });
    if (!saved) {
      throw new InvoiceNotFoundError(invoice.id);
    }
    return this.toDomain(saved);
  }

  private toDomain(row: InvoiceEntity): Invoice {
    return Invoice.create({
      id: row.id,
      tenantId: row.tenantId,
      stripeInvoiceId: row.stripeInvoiceId,
      amountCents: row.amountCents,
      currency: row.currency,
      status: COLUMN_TO_STATUS[row.status],
      description: row.description,
      customerEmail: row.customerEmail,
      paidAt: row.paidAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      version: row.version,
    });
  }
}
