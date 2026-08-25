import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import {
  CreateInvoiceParams,
  FindInvoiceByStripeIdParams,
  FindInvoiceParams,
  InvoiceRepository,
  ListInvoicesParams,
  UpdateInvoiceStatusParams,
} from '../../../core/application/ports/invoice.repository';
import { Invoice, InvoiceStatus } from '../../../core/domain/invoice.entity';
import { InvoiceEntity, InvoiceStatusColumn } from './invoice.entity';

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
  ) {}

  async findById(params: FindInvoiceParams): Promise<Invoice | null> {
    const row = await this.repo.findOne({
      where: { id: params.id, tenantId: params.tenantId },
    });
    return row ? this.toDomain(row) : null;
  }

  async findByStripeId(
    params: FindInvoiceByStripeIdParams,
  ): Promise<Invoice | null> {
    const row = await this.repo.findOne({
      where: { stripeInvoiceId: params.stripeInvoiceId },
    });
    return row ? this.toDomain(row) : null;
  }

  async list(params: ListInvoicesParams): Promise<Invoice[]> {
    const rows = await this.repo.find({
      where: { tenantId: params.tenantId },
      order: { createdAt: 'DESC' },
    });
    return rows.map((row) => this.toDomain(row));
  }

  async create(params: CreateInvoiceParams): Promise<Invoice> {
    const row = await this.repo.save(
      this.repo.create({
        id: randomUUID(),
        tenantId: params.tenantId,
        amountCents: params.amountCents,
        currency: params.currency,
        description: params.description,
        customerEmail: params.customerEmail,
      }),
    );
    return this.toDomain(row);
  }

  async updateStatus(params: UpdateInvoiceStatusParams): Promise<Invoice> {
    await this.repo.update(
      { id: params.id, tenantId: params.tenantId },
      {
        status: STATUS_TO_COLUMN[params.status],
        stripeInvoiceId: params.stripeInvoiceId,
        paidAt: params.paidAt,
      },
    );
    const row = await this.repo.findOne({
      where: { id: params.id, tenantId: params.tenantId },
    });
    if (!row) {
      throw new Error(`Invoice ${params.id} not found after update`);
    }
    return this.toDomain(row);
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
    });
  }
}
