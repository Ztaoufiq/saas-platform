import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
} from 'typeorm';

export enum ProjectAttachmentStatusColumn {
  PENDING = 'pending',
  ACTIVE = 'active',
}

@Entity('project_attachments')
@Index(['tenantId', 'projectId'])
export class ProjectAttachmentEntity {
  @PrimaryColumn('uuid')
  id: string;

  @Index()
  @Column('uuid')
  tenantId: string;

  @Column('uuid')
  projectId: string;

  @Column({ name: 'file_name', type: 'varchar', length: 255 })
  fileName: string;

  @Column({ name: 'content_type', type: 'varchar', length: 255 })
  contentType: string;

  @Column({ name: 'content_length', type: 'int' })
  contentLength: number;

  @Column({ name: 'checksum_sha256', type: 'varchar', length: 64 })
  checksumSha256: string;

  @Column({
    type: 'enum',
    enum: ProjectAttachmentStatusColumn,
    enumName: 'project_attachments_status_enum',
    default: ProjectAttachmentStatusColumn.PENDING,
  })
  status: ProjectAttachmentStatusColumn;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @Column({
    name: 'updated_at',
    type: 'timestamp',
    default: () => 'CURRENT_TIMESTAMP',
  })
  updatedAt: Date;

  @Column({ type: 'int', default: 1 })
  version: number;
}
