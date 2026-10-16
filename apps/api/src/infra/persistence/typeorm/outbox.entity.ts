import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
} from 'typeorm';
import { OutboxStatus } from '../../../core/domain/outbox-entry.entity';

@Entity('outbox')
@Index('IDX_outbox_status_createdAt', ['status', 'createdAt'])
export class OutboxEntity {
  @PrimaryColumn('uuid')
  id: string;

  @Index('IDX_outbox_tenantId')
  @Column('uuid')
  tenantId: string;

  @Column('varchar')
  type: string;

  @Column({ type: 'jsonb', nullable: false })
  payload: Record<string, unknown>;

  @Column({ type: 'timestamptz' })
  occurredAt: Date;

  @Index('IDX_outbox_status')
  @Column({
    type: 'varchar',
    default: OutboxStatus.Pending,
  })
  status: OutboxStatus;

  @Column({ type: 'int', default: 0 })
  attempts: number;

  @Column({ type: 'text', nullable: true })
  lastError: string | null;

  @Column({ type: 'varchar', nullable: true })
  correlationId: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  processedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @Column({
    type: 'timestamptz',
    default: () => 'CURRENT_TIMESTAMP',
  })
  updatedAt: Date;

  @Column({ type: 'int', default: 1 })
  version: number;
}
