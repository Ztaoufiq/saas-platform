import { Module } from '@nestjs/common';
import { QueueModule } from '../../infra/queue/queue.module';
import { AUDIT_GATEWAY } from '../../core/application/ports/audit-gateway';
import type { AuditGateway } from '../../core/application/ports/audit-gateway';
import { DOMAIN_EVENT_PUBLISHER } from '../../core/application/ports/domain-event-publisher';
import type { DomainEventPublisher } from '../../core/application/ports/domain-event-publisher';
import { PROJECT_REPOSITORY } from '../../core/application/ports/project.repository';
import type { ProjectRepository } from '../../core/application/ports/project.repository';
import { TRANSACTION_MANAGER } from '../../core/application/ports/transaction-manager';
import type { TransactionManager } from '../../core/application/ports/transaction-manager';
import { CreateProjectUseCase } from '../../core/application/use-cases/create-project.use-case';
import { DeleteProjectUseCase } from '../../core/application/use-cases/delete-project.use-case';
import { GetProjectUseCase } from '../../core/application/use-cases/get-project.use-case';
import { ListProjectsUseCase } from '../../core/application/use-cases/list-projects.use-case';
import { UpdateProjectUseCase } from '../../core/application/use-cases/update-project.use-case';
import { ProjectsController } from './projects.controller';

@Module({
  imports: [QueueModule],
  controllers: [ProjectsController],
  providers: [
    {
      provide: CreateProjectUseCase,
      useFactory: (
        repo: ProjectRepository,
        audit: AuditGateway,
        events: DomainEventPublisher,
        tx: TransactionManager,
      ) => new CreateProjectUseCase(repo, audit, events, tx),
      inject: [
        PROJECT_REPOSITORY,
        AUDIT_GATEWAY,
        DOMAIN_EVENT_PUBLISHER,
        TRANSACTION_MANAGER,
      ],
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
      useFactory: (repo: ProjectRepository, audit: AuditGateway) =>
        new UpdateProjectUseCase(repo, audit),
      inject: [PROJECT_REPOSITORY, AUDIT_GATEWAY],
    },
    {
      provide: DeleteProjectUseCase,
      useFactory: (repo: ProjectRepository, audit: AuditGateway) =>
        new DeleteProjectUseCase(repo, audit),
      inject: [PROJECT_REPOSITORY, AUDIT_GATEWAY],
    },
  ],
})
export class ProjectsModule {}
