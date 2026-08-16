import { Module } from '@nestjs/common';
import { PROJECT_REPOSITORY } from '../../core/application/ports/project.repository';
import type { ProjectRepository } from '../../core/application/ports/project.repository';
import { CreateProjectUseCase } from '../../core/application/use-cases/create-project.use-case';
import { DeleteProjectUseCase } from '../../core/application/use-cases/delete-project.use-case';
import { GetProjectUseCase } from '../../core/application/use-cases/get-project.use-case';
import { ListProjectsUseCase } from '../../core/application/use-cases/list-projects.use-case';
import { UpdateProjectUseCase } from '../../core/application/use-cases/update-project.use-case';
import { ProjectsController } from './projects.controller';

@Module({
  controllers: [ProjectsController],
  providers: [
    {
      provide: CreateProjectUseCase,
      useFactory: (repo: ProjectRepository) => new CreateProjectUseCase(repo),
      inject: [PROJECT_REPOSITORY],
    },
    {
      provide: GetProjectUseCase,
      useFactory: (repo: ProjectRepository) => new GetProjectUseCase(repo),
      inject: [PROJECT_REPOSITORY],
    },
    {
      provide: ListProjectsUseCase,
      useFactory: (repo: ProjectRepository) => new ListProjectsUseCase(repo),
      inject: [PROJECT_REPOSITORY],
    },
    {
      provide: UpdateProjectUseCase,
      useFactory: (repo: ProjectRepository) => new UpdateProjectUseCase(repo),
      inject: [PROJECT_REPOSITORY],
    },
    {
      provide: DeleteProjectUseCase,
      useFactory: (repo: ProjectRepository) => new DeleteProjectUseCase(repo),
      inject: [PROJECT_REPOSITORY],
    },
  ],
})
export class ProjectsModule {}
