import { Module } from '@nestjs/common';
import { QueueModule } from '../../infra/queue/queue.module';
import { ObjectStorageModule } from '../../infra/storage/object-storage.module';
import { AUDIT_GATEWAY } from '../../core/application/ports/audit-gateway';
import type { AuditGateway } from '../../core/application/ports/audit-gateway';
import { DOMAIN_EVENT_PUBLISHER } from '../../core/application/ports/domain-event-publisher';
import type { DomainEventPublisher } from '../../core/application/ports/domain-event-publisher';
import { OBJECT_STORAGE } from '../../core/application/ports/object-storage';
import type { ObjectStorage } from '../../core/application/ports/object-storage';
import { PROJECT_ATTACHMENT_REPOSITORY } from '../../core/application/ports/project-attachment.repository';
import type { ProjectAttachmentRepository } from '../../core/application/ports/project-attachment.repository';
import { PROJECT_REPOSITORY } from '../../core/application/ports/project.repository';
import type { ProjectRepository } from '../../core/application/ports/project.repository';
import { TRANSACTION_MANAGER } from '../../core/application/ports/transaction-manager';
import type { TransactionManager } from '../../core/application/ports/transaction-manager';
import { CleanupExpiredProjectAttachmentsUseCase } from '../../core/application/use-cases/cleanup-expired-project-attachments.use-case';
import { ConfirmProjectAttachmentUploadUseCase } from '../../core/application/use-cases/confirm-project-attachment-upload.use-case';
import { CreateProjectAttachmentUseCase } from '../../core/application/use-cases/create-project-attachment.use-case';
import { CreateProjectUseCase } from '../../core/application/use-cases/create-project.use-case';
import { DeleteProjectAttachmentUseCase } from '../../core/application/use-cases/delete-project-attachment.use-case';
import { DeleteProjectUseCase } from '../../core/application/use-cases/delete-project.use-case';
import { GetProjectUseCase } from '../../core/application/use-cases/get-project.use-case';
import { ListProjectAttachmentsUseCase } from '../../core/application/use-cases/list-project-attachments.use-case';
import { ListProjectsUseCase } from '../../core/application/use-cases/list-projects.use-case';
import { UpdateProjectUseCase } from '../../core/application/use-cases/update-project.use-case';
import { ProjectAttachmentsController } from './project-attachments.controller';
import { ProjectsController } from './projects.controller';

@Module({
  imports: [QueueModule, ObjectStorageModule],
  controllers: [ProjectsController, ProjectAttachmentsController],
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
    {
      provide: CreateProjectAttachmentUseCase,
      useFactory: (
        projectRepo: ProjectRepository,
        attachmentRepo: ProjectAttachmentRepository,
        storage: ObjectStorage,
      ) =>
        new CreateProjectAttachmentUseCase(
          projectRepo,
          attachmentRepo,
          storage,
        ),
      inject: [
        PROJECT_REPOSITORY,
        PROJECT_ATTACHMENT_REPOSITORY,
        OBJECT_STORAGE,
      ],
    },
    {
      provide: ListProjectAttachmentsUseCase,
      useFactory: (
        projectRepo: ProjectRepository,
        attachmentRepo: ProjectAttachmentRepository,
      ) => new ListProjectAttachmentsUseCase(projectRepo, attachmentRepo),
      inject: [PROJECT_REPOSITORY, PROJECT_ATTACHMENT_REPOSITORY],
    },
    {
      provide: DeleteProjectAttachmentUseCase,
      useFactory: (
        projectRepo: ProjectRepository,
        attachmentRepo: ProjectAttachmentRepository,
        storage: ObjectStorage,
      ) =>
        new DeleteProjectAttachmentUseCase(
          projectRepo,
          attachmentRepo,
          storage,
        ),
      inject: [
        PROJECT_REPOSITORY,
        PROJECT_ATTACHMENT_REPOSITORY,
        OBJECT_STORAGE,
      ],
    },
    {
      provide: ConfirmProjectAttachmentUploadUseCase,
      useFactory: (
        projectRepo: ProjectRepository,
        attachmentRepo: ProjectAttachmentRepository,
        storage: ObjectStorage,
      ) =>
        new ConfirmProjectAttachmentUploadUseCase(
          projectRepo,
          attachmentRepo,
          storage,
        ),
      inject: [
        PROJECT_REPOSITORY,
        PROJECT_ATTACHMENT_REPOSITORY,
        OBJECT_STORAGE,
      ],
    },
    {
      provide: CleanupExpiredProjectAttachmentsUseCase,
      useFactory: (
        projectRepo: ProjectRepository,
        attachmentRepo: ProjectAttachmentRepository,
        storage: ObjectStorage,
      ) =>
        new CleanupExpiredProjectAttachmentsUseCase(
          projectRepo,
          attachmentRepo,
          storage,
        ),
      inject: [
        PROJECT_REPOSITORY,
        PROJECT_ATTACHMENT_REPOSITORY,
        OBJECT_STORAGE,
      ],
    },
  ],
})
export class ProjectsModule {}
