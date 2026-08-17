import { Module } from '@nestjs/common';
import { QueueModule } from '../../infra/queue/queue.module';
import { AUDIT_GATEWAY } from '../../core/application/ports/audit-gateway';
import type { AuditGateway } from '../../core/application/ports/audit-gateway';
import { EMAIL_QUEUE } from '../../core/application/ports/email-queue';
import type { EmailQueue } from '../../core/application/ports/email-queue';
import { USER_REPOSITORY } from '../../core/application/ports/user.repository';
import type { UserRepository } from '../../core/application/ports/user.repository';
import { InviteMemberUseCase } from '../../core/application/use-cases/invite-member.use-case';
import { ListUsersUseCase } from '../../core/application/use-cases/list-users.use-case';
import { RemoveUserUseCase } from '../../core/application/use-cases/remove-user.use-case';
import { UpdateUserRoleUseCase } from '../../core/application/use-cases/update-user-role.use-case';
import { UsersController } from './users.controller';

@Module({
  imports: [QueueModule],
  controllers: [UsersController],
  providers: [
    {
      provide: ListUsersUseCase,
      useFactory: (repo: UserRepository) => new ListUsersUseCase(repo),
      inject: [USER_REPOSITORY],
    },
    {
      provide: UpdateUserRoleUseCase,
      useFactory: (repo: UserRepository, audit: AuditGateway) =>
        new UpdateUserRoleUseCase(repo, audit),
      inject: [USER_REPOSITORY, AUDIT_GATEWAY],
    },
    {
      provide: RemoveUserUseCase,
      useFactory: (repo: UserRepository, audit: AuditGateway) =>
        new RemoveUserUseCase(repo, audit),
      inject: [USER_REPOSITORY, AUDIT_GATEWAY],
    },
    {
      provide: InviteMemberUseCase,
      useFactory: (
        repo: UserRepository,
        emailQueue: EmailQueue,
        audit: AuditGateway,
      ) => new InviteMemberUseCase(repo, emailQueue, audit),
      inject: [USER_REPOSITORY, EMAIL_QUEUE, AUDIT_GATEWAY],
    },
  ],
})
export class UsersModule {}
