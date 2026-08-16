import { Module } from '@nestjs/common';
import { USER_REPOSITORY } from '../../core/application/ports/user.repository';
import type { UserRepository } from '../../core/application/ports/user.repository';
import { ListUsersUseCase } from '../../core/application/use-cases/list-users.use-case';
import { RemoveUserUseCase } from '../../core/application/use-cases/remove-user.use-case';
import { UpdateUserRoleUseCase } from '../../core/application/use-cases/update-user-role.use-case';
import { UsersController } from './users.controller';

@Module({
  controllers: [UsersController],
  providers: [
    {
      provide: ListUsersUseCase,
      useFactory: (repo: UserRepository) => new ListUsersUseCase(repo),
      inject: [USER_REPOSITORY],
    },
    {
      provide: UpdateUserRoleUseCase,
      useFactory: (repo: UserRepository) => new UpdateUserRoleUseCase(repo),
      inject: [USER_REPOSITORY],
    },
    {
      provide: RemoveUserUseCase,
      useFactory: (repo: UserRepository) => new RemoveUserUseCase(repo),
      inject: [USER_REPOSITORY],
    },
  ],
})
export class UsersModule {}
