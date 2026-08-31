import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { QueryFailedError, Repository } from 'typeorm';
import type {
  CursorPage,
  CursorParams,
} from '../../../core/application/ports/pagination';
import {
  CreateProjectParams,
  DeleteProjectParams,
  FindProjectBySlugParams,
  FindProjectParams,
  ProjectRepository,
  UpdateProjectParams,
} from '../../../core/application/ports/project.repository';
import { Project } from '../../../core/domain/project.entity';
import { ConflictError, NotFoundError } from '../../../core/errors/domain-error';
import { decodeCursor, encodeCursor } from './cursor';
import { ProjectEntity } from './project.entity';
import { TransactionContextStorage } from './transaction-context';

@Injectable()
export class TypeOrmProjectRepository implements ProjectRepository {
  constructor(
    @InjectRepository(ProjectEntity)
    private readonly repo: Repository<ProjectEntity>,
    @Inject(TransactionContextStorage)
    private readonly context: TransactionContextStorage,
  ) {}

  private manager(): Repository<ProjectEntity> {
    const active = this.context.getActiveManager();
    return active ? active.getRepository(ProjectEntity) : this.repo;
  }

  async findById(params: FindProjectParams): Promise<Project | null> {
    try {
      const row = await this.manager().findOne({
        where: { id: params.id, tenantId: params.tenantId },
      });
      return row ? this.toDomain(row) : null;
    } catch (error) {
      throw this.mapReadError(error);
    }
  }

  async findBySlug(params: FindProjectBySlugParams): Promise<Project | null> {
    try {
      const row = await this.manager().findOne({
        where: { slug: params.slug, tenantId: params.tenantId },
      });
      return row ? this.toDomain(row) : null;
    } catch (error) {
      throw this.mapReadError(error);
    }
  }

  async list(params: CursorParams): Promise<CursorPage<Project>> {
    try {
      const manager = this.manager();
      const qb = manager
        .createQueryBuilder('project')
        .where('project.tenantId = :tenantId', { tenantId: params.tenantId })
        .orderBy('project.createdAt', 'ASC')
        .addOrderBy('project.id', 'ASC')
        .take(params.limit + 1);

      if (params.cursor) {
        const cursor = decodeCursor(params.cursor);
        qb.andWhere(
          '(project.createdAt > :cursorCreatedAt OR (project.createdAt = :cursorCreatedAt AND project.id > :cursorId))',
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

  async create(params: CreateProjectParams): Promise<Project> {
    try {
      const manager = this.manager();
      const row = await manager.save(
        manager.create({
          id: randomUUID(),
          tenantId: params.tenantId,
          name: params.name,
          slug: params.slug,
          description: params.description,
        }),
      );
      return this.toDomain(row);
    } catch (error) {
      throw this.mapPersistenceError(error, params.slug);
    }
  }

  async update(params: UpdateProjectParams): Promise<Project> {
    try {
      const manager = this.manager();
      await manager.update(
        { id: params.id, tenantId: params.tenantId },
        {
          name: params.name,
          slug: params.slug,
          description: params.description,
        },
      );

      const row = await manager.findOne({
        where: { id: params.id, tenantId: params.tenantId },
      });
      if (!row) {
        throw new NotFoundError('Project', params.id);
      }
      return this.toDomain(row);
    } catch (error) {
      throw this.mapPersistenceError(error, params.slug);
    }
  }

  async delete(params: DeleteProjectParams): Promise<void> {
    await this.manager().delete({ id: params.id, tenantId: params.tenantId });
  }

  private mapPersistenceError(error: unknown, slug: string): Error {
    if (
      error instanceof QueryFailedError &&
      (error.driverError as { code?: string } | undefined)?.code === '23505'
    ) {
      return new ConflictError(
        'Project',
        `slug "${slug}" déjà utilisé dans ce tenant`,
      );
    }
    return error instanceof Error ? error : new Error(String(error));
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

  private toDomain(row: ProjectEntity): Project {
    return Project.create({
      id: row.id,
      tenantId: row.tenantId,
      name: row.name,
      slug: row.slug,
      description: row.description,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }
}
