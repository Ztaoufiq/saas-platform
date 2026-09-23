import {
  Column,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * Read-only projection of the `projects` table (see ReadUserEntity).
 */
@Entity('projects')
export class ReadProjectEntity {
  @PrimaryColumn('uuid')
  id: string;

  @Column('uuid')
  tenantId: string;

  @Column({ length: 120 })
  name: string;

  @Column({ length: 80 })
  slug: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @UpdateDateColumn()
  updatedAt: Date;
}