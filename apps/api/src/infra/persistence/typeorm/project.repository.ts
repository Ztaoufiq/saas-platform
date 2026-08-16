import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { QueryFailedError, Repository } from 'typeorm';
import {
  CreateProjectParams,
  DeleteProjectParams,
  FindProjectBySlugParams,
  FindProjectParams,
  ListProjectsParams,
  ProjectRepository,
  UpdateProjectParams,
} from '../../../core/application/ports/project.repository';
import { Project } from '../../../core/domain/project.entity';
import { ConflictError, NotFoundError } from '../../../core/errors/domain-error';
import { ProjectEntity } from './project.entity';

@Injectable()
export class TypeOrmProjectRepository implements ProjectRepository {
  constructor(
    @InjectRepository(ProjectEntity)
    private readonly repo: Repository<ProjectEntity>,
  ) {}

  async findById(params: FindProjectParams): Promise<Project | null> {
    try {
      const row = await this.repo.findOne({
        where: { id: params.id, tenantId: params.tenantId },
      });
      return row ? this.toDomain(row) : null;
    } catch (error) {
      throw this.mapReadError(error);
    }
  }

  async findBySlug(params: FindProjectBySlugParams): Promise<Project | null> {
    try {
      const row = await this.repo.findOne({
        where: { slug: params.slug, tenantId: params.tenantId },
      });
      return row ? this.toDomain(row) : null;
    } catch (error) {
      throw this.mapReadError(error);
    }
  }

  async list(params: ListProjectsParams): Promise<Project[]> {
    try {
      const rows = await this.repo.find({
        where: { tenantId: params.tenantId },
        order: { createdAt: 'ASC' },
      });
      return rows.map((row) => this.toDomain(row));
    } catch (error) {
      throw this.mapReadError(error);
    }
  }

  async create(params: CreateProjectParams): Promise<Project> {
    try {
      const row = await this.repo.save(
        this.repo.create({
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
      await this.repo.update(
        { id: params.id, tenantId: params.tenantId },
        {
          name: params.name,
          slug: params.slug,
          description: params.description,
        },
      );

      const row = await this.repo.findOne({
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
    await this.repo.delete({ id: params.id, tenantId: params.tenantId });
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
