import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

export enum ReadUserRole {
  Owner = 'owner',
  Admin = 'admin',
  Member = 'member',
}

/**
 * Read-only projection of the `users` table, consumed by the search worker
 * through the `search_reader` Postgres role. Only the columns needed to build
 * an indexed document are mapped.
 */
@Entity('users')
export class ReadUserEntity {
  @PrimaryColumn('uuid')
  id: string;

  @Column('uuid')
  tenantId: string;

  @Column({ length: 120 })
  displayName: string;

  @Column({ type: 'enum', enum: ReadUserRole, default: ReadUserRole.Member })
  role: ReadUserRole;

  @CreateDateColumn()
  createdAt: Date;
}