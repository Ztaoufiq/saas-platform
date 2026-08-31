import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { QueryFailedError, Repository } from 'typeorm';
import { N8nWorkflowNotFoundError } from '../../../core/errors/n8n-workflow-not-found.error';
import type {
  CreateWorkflowParams,
  FindActiveByEventTypeParams,
  FindWorkflowParams,
  ToggleWorkflowParams,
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

  async create(params: CreateWorkflowParams): Promise<Workflow> {
    try {
      const manager = this.manager();
      const row = await manager.save(
        manager.create({
          id: randomUUID(),
          tenantId: params.tenantId,
          name: params.name,
          n8nWorkflowId: params.n8nWorkflowId,
          webhookUrl: params.webhookUrl,
          eventType: params.eventType,
          isActive: true,
        }),
      );
      return this.toDomain(row);
    } catch (error) {
      throw error instanceof Error ? error : new Error(String(error));
    }
  }

  async toggleActive(params: ToggleWorkflowParams): Promise<Workflow> {
    try {
      const manager = this.manager();
      const existing = await manager.findOne({
        where: { id: params.id, tenantId: params.tenantId },
      });
      if (!existing) {
        throw new N8nWorkflowNotFoundError(params.id);
      }

      await manager.update(
        { id: params.id, tenantId: params.tenantId },
        { isActive: !existing.isActive },
      );

      const updated = await manager.findOne({
        where: { id: params.id, tenantId: params.tenantId },
      });
      if (!updated) {
        throw new N8nWorkflowNotFoundError(params.id);
      }
      return this.toDomain(updated);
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
    });
  }
}
