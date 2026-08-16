import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

@Entity('projects')
@Unique(['tenantId', 'slug'])
export class ProjectEntity {
  @PrimaryColumn('uuid')
  id: string;

  @Index()
  @Column('uuid')
  tenantId: string;

  @Column({ length: 120 })
  name: string;

  @Column({ length: 80 })
  slug: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
