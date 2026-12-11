import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, QueryFailedError, Repository } from 'typeorm';
import type { CursorPage } from '../../../core/application/ports/pagination';
import type {
  DeleteProjectAttachmentParams,
  FindProjectAttachmentParams,
  ListPendingProjectAttachmentsParams,
  ListProjectAttachmentsParams,
  ProjectAttachmentRepository,
} from '../../../core/application/ports/project-attachment.repository';
import {
  ProjectAttachment,
  ProjectAttachmentStatus,
} from '../../../core/domain/project-attachment.entity';
import {
  ConflictError,
  NotFoundError,
} from '../../../core/errors/domain-error';
import { decodeCursor, encodeCursor } from './cursor';
import {
  ProjectAttachmentEntity,
  ProjectAttachmentStatusColumn,
} from './project-attachment.entity';
import { TransactionContextStorage } from './transaction-context';

@Injectable()
export class TypeOrmProjectAttachmentRepository
  implements ProjectAttachmentRepository
{
  constructor(
    @InjectRepository(ProjectAttachmentEntity)
    private readonly repo: Repository<ProjectAttachmentEntity>,
    @Inject(TransactionContextStorage)
    private readonly context: TransactionContextStorage,
  ) {}

  private manager(): Repository<ProjectAttachmentEntity> {
    const active = this.context.getActiveManager();
    return active ? active.getRepository(ProjectAttachmentEntity) : this.repo;
  }

  async findById(
    params: FindProjectAttachmentParams,
  ): Promise<ProjectAttachment | null> {
    try {
      const row = await this.manager().findOne({
        where: {
          id: params.id,
          tenantId: params.tenantId,
          projectId: params.projectId,
        },
      });
      return row ? this.toDomain(row) : null;
    } catch (error) {
      throw this.mapReadError(error);
    }
  }

  async listByProject(
    params: ListProjectAttachmentsParams,
  ): Promise<CursorPage<ProjectAttachment>> {
    try {
      const qb = this.manager()
        .createQueryBuilder('attachment')
        .where('attachment.tenantId = :tenantId', { tenantId: params.tenantId })
        .andWhere('attachment.projectId = :projectId', {
          projectId: params.projectId,
        })
        .orderBy('attachment.createdAt', 'ASC')
        .addOrderBy('attachment.id', 'ASC')
        .take(params.limit + 1);

      if (params.cursor) {
        const cursor = decodeCursor(params.cursor);
        qb.andWhere(
          '(attachment.createdAt > :cursorCreatedAt OR (attachment.createdAt = :cursorCreatedAt AND attachment.id > :cursorId))',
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
    } catch (error) {
      throw this.mapReadError(error);
    }
  }

  async listPendingOlderThan(
    params: ListPendingProjectAttachmentsParams,
  ): Promise<ProjectAttachment[]> {
    try {
      const rows = await this.manager().find({
        where: {
          tenantId: params.tenantId,
          projectId: params.projectId,
          status: ProjectAttachmentStatusColumn.PENDING,
          createdAt: LessThan(params.createdBefore),
        },
        order: { createdAt: 'ASC', id: 'ASC' },
      });
      return rows.map((row) => this.toDomain(row));
    } catch (error) {
      throw this.mapReadError(error);
    }
  }

  async save(attachment: ProjectAttachment): Promise<ProjectAttachment> {
    const manager = this.manager();

    try {
      if (attachment.version === 0) {
        await manager.insert({
          id: attachment.id,
          tenantId: attachment.tenantId,
          projectId: attachment.projectId,
          fileName: attachment.fileName,
          contentType: attachment.contentType,
          contentLength: attachment.contentLength,
          checksumSha256: attachment.checksumSha256,
          status: this.toColumnStatus(attachment.status),
          version: 1,
          createdAt: attachment.createdAt,
          updatedAt: attachment.updatedAt,
        });
      } else {
        const result = await manager.update(
          {
            id: attachment.id,
            tenantId: attachment.tenantId,
            projectId: attachment.projectId,
            version: attachment.version,
          },
          {
            fileName: attachment.fileName,
            contentType: attachment.contentType,
            contentLength: attachment.contentLength,
            checksumSha256: attachment.checksumSha256,
            status: this.toColumnStatus(attachment.status),
            updatedAt: attachment.updatedAt,
            version: attachment.version + 1,
          },
        );

        // `affected === 0` means the (id, tenantId, projectId, version) tuple
        // did not match: an optimistic-lock conflict, or a row not visible in
        // this tenant/project. Fail closed and never leak existence.
        if (result.affected === 0) {
          throw new ConflictError(
            'PROJECT_ATTACHMENT',
            'modification concurrente détectée',
          );
        }
      }
    } catch (error) {
      throw this.mapPersistenceError(error);
    }

    let saved: ProjectAttachmentEntity | null;
    try {
      saved = await manager.findOne({
        where: {
          id: attachment.id,
          tenantId: attachment.tenantId,
          projectId: attachment.projectId,
        },
      });
    } catch (error) {
      throw this.mapReadError(error);
    }
    if (!saved) {
      throw new NotFoundError('ProjectAttachment', attachment.id);
    }
    return this.toDomain(saved);
  }

  async delete(params: DeleteProjectAttachmentParams): Promise<void> {
    await this.manager().delete({
      id: params.id,
      tenantId: params.tenantId,
      projectId: params.projectId,
    });
  }

  private mapPersistenceError(error: unknown): Error {
    if (
      error instanceof QueryFailedError &&
      (error.driverError as { code?: string } | undefined)?.code === '23505'
    ) {
      return new ConflictError(
        'PROJECT_ATTACHMENT',
        'modification concurrente détectée',
      );
    }
    return error instanceof Error ? error : new Error(String(error));
  }

  private mapReadError(error: unknown): Error {
    if (
      error instanceof QueryFailedError &&
      (error.driverError as { code?: string } | undefined)?.code === '22P02'
    ) {
      return new BadRequestException('identifiant invalide (uuid attendu)');
    }
    return error instanceof Error ? error : new Error(String(error));
  }

  private toDomain(row: ProjectAttachmentEntity): ProjectAttachment {
    return ProjectAttachment.create({
      id: row.id,
      tenantId: row.tenantId,
      projectId: row.projectId,
      fileName: row.fileName,
      contentType: row.contentType,
      contentLength: row.contentLength,
      checksumSha256: row.checksumSha256,
      status: this.toDomainStatus(row.status),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      version: row.version,
    });
  }

  private toDomainStatus(
    status: ProjectAttachmentStatusColumn,
  ): ProjectAttachmentStatus {
    return status === ProjectAttachmentStatusColumn.ACTIVE
      ? ProjectAttachmentStatus.ACTIVE
      : ProjectAttachmentStatus.PENDING;
  }

  private toColumnStatus(
    status: ProjectAttachmentStatus,
  ): ProjectAttachmentStatusColumn {
    return status === ProjectAttachmentStatus.ACTIVE
      ? ProjectAttachmentStatusColumn.ACTIVE
      : ProjectAttachmentStatusColumn.PENDING;
  }
}
