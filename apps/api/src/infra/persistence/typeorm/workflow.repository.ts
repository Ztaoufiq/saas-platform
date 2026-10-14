import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { ConflictError } from '../../../core/errors/domain-error';
import { N8nWorkflowNotFoundError } from '../../../core/errors/n8n-workflow-not-found.error';
import type {
  FindActiveByEventTypeParams,
  FindWorkflowParams,
  WorkflowRepository,
} from '../../../core/application/ports/workflow.repository';
import type {
  CursorPage,
  CursorParams,
} from '../../../core/application/ports/pagination';
import { Workflow } from '../../../core/domain/workflow.entity';
import { decodeCursor, encodeCursor } from './cursor';
import { TransactionContextStorage } from './transaction-context';
import { WorkflowEntity } from './workflow.entity';

@Injectable()
export class TypeOrmWorkflowRepository implements WorkflowRepository {
  constructor(
    @InjectRepository(WorkflowEntity)
    private readonly repo: Repository<WorkflowEntity>,
    @Inject(TransactionContextStorage)
    private readonly context: TransactionContextStorage,
  ) {}

  private manager(): Repository<WorkflowEntity> {
    const active = this.context.getActiveManager();
    return active ? active.getRepository(WorkflowEntity) : this.repo;
  }

  async findById(params: FindWorkflowParams): Promise<Workflow | null> {
    try {
      const row = await this.manager().findOne({
        where: { id: params.id, tenantId: params.tenantId },
      });
      return row ? this.toDomain(row) : null;
    } catch (error) {
      throw this.mapReadError(error);
    }
  }

  async list(params: CursorParams): Promise<CursorPage<Workflow>> {
    try {
      const manager = this.manager();
      const qb = manager
        .createQueryBuilder('workflow')
        .where('workflow.tenantId = :tenantId', { tenantId: params.tenantId })
        .orderBy('workflow.createdAt', 'ASC')
        .addOrderBy('workflow.id', 'ASC')
        .take(params.limit + 1);

      if (params.cursor) {
        const cursor = decodeCursor(params.cursor);
        qb.andWhere(
          '(workflow.createdAt > :cursorCreatedAt OR (workflow.createdAt = :cursorCreatedAt AND workflow.id > :cursorId))',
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

  async save(workflow: Workflow): Promise<Workflow> {
    try {
      const manager = this.manager();

      if (workflow.version === 0) {
        await manager.insert({
          id: workflow.id,
          tenantId: workflow.tenantId,
          name: workflow.name,
          n8nWorkflowId: workflow.n8nWorkflowId,
          webhookUrl: workflow.webhookUrl,
          eventType: workflow.eventType,
          isActive: workflow.isActive,
          version: 1,
          createdAt: workflow.createdAt,
          updatedAt: workflow.updatedAt,
        });
      } else {
        const result = await manager.update(
          {
            id: workflow.id,
            tenantId: workflow.tenantId,
            version: workflow.version,
          },
          {
            name: workflow.name,
            n8nWorkflowId: workflow.n8nWorkflowId,
            webhookUrl: workflow.webhookUrl,
            eventType: workflow.eventType,
            isActive: workflow.isActive,
            version: workflow.version + 1,
            updatedAt: workflow.updatedAt,
          },
        );

        // `affected === 0` means the (id, tenantId, version) tuple did not
        // match: an optimistic-lock conflict, or a row that is not visible in
        // this tenant. We fail closed with a conflict and never leak existence.
        if (result.affected === 0) {
          throw new ConflictError(
            'WORKFLOW',
            'modification concurrente détectée',
          );
        }
      }

      const saved = await manager.findOne({
        where: { id: workflow.id, tenantId: workflow.tenantId },
      });
      if (!saved) {
        throw new N8nWorkflowNotFoundError(workflow.id);
      }
      return this.toDomain(saved);
    } catch (error) {
      throw this.mapReadError(error);
    }
  }

  async findActiveByEventType(
    params: FindActiveByEventTypeParams,
  ): Promise<Workflow[]> {
    try {
      const rows = await this.manager().find({
        where: {
          tenantId: params.tenantId,
          eventType: params.eventType,
          isActive: true,
        },
      });
      return rows.map((row) => this.toDomain(row));
    } catch (error) {
      throw this.mapReadError(error);
    }
  }

  private mapReadError(error: unknown): Error {
    if (
      error instanceof QueryFailedError &&
      (error.driverError as { code?: string } | undefined)?.code === '22P02'
    ) {
      return new BadRequestException('tenantId invalide (uuid attendu)');
    }
    return error instanceof Error ? error : new Error(String(error));
  }

  private toDomain(row: WorkflowEntity): Workflow {
    return Workflow.create({
      id: row.id,
      tenantId: row.tenantId,
      name: row.name,
      n8nWorkflowId: row.n8nWorkflowId,
      webhookUrl: row.webhookUrl,
      eventType: row.eventType,
      isActive: row.isActive,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      version: row.version,
    });
  }
}
