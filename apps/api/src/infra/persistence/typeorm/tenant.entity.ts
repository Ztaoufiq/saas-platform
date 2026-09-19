import { Column, CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity('tenants')
export class TenantEntity {
  @PrimaryColumn('uuid')
  id: string;

  @Column({ length: 120 })
  name: string;

  @Index({ unique: true })
  @Column({ length: 80 })
  slug: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  emailDomain: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
