import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  Unique,
} from 'typeorm';

export enum UserRoleColumn {
  Owner = 'owner',
  Admin = 'admin',
  Member = 'member',
}

@Entity('users')
@Unique(['tenantId', 'email'])
export class UserEntity {
  @PrimaryColumn('uuid')
  id: string;

  @Index()
  @Column('uuid')
  tenantId: string;

  @Column({ length: 255 })
  email: string;

  @Column({ length: 120 })
  displayName: string;

  @Column({ type: 'enum', enum: UserRoleColumn, default: UserRoleColumn.Member })
  role: UserRoleColumn;

  @CreateDateColumn()
  createdAt: Date;

  @Column({ type: 'timestamptz', default: () => 'CURRENT_TIMESTAMP' })
  updatedAt: Date;

  @Column({ type: 'int', default: 1 })
  version: number;
}
