import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

export enum ReadInvoiceStatus {
  Draft = 'draft',
  Pending = 'pending',
  Paid = 'paid',
  Failed = 'failed',
  Cancelled = 'cancelled',
}

/**
 * Read-only projection of the `invoices` table (see ReadUserEntity).
 */
@Entity('invoices')
export class ReadInvoiceEntity {
  @PrimaryColumn('uuid')
  id: string;

  @Column('uuid')
  tenantId: string;

  @Column({ name: 'amount_cents', type: 'int' })
  amountCents: number;

  @Column({ type: 'varchar', length: 3, default: 'usd' })
  currency: string;

  @Column({
    type: 'enum',
    enum: ReadInvoiceStatus,
    default: ReadInvoiceStatus.Draft,
  })
  status: ReadInvoiceStatus;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}