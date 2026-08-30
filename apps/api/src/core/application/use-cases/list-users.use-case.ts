import { User } from '../../domain/user.entity';
import type { UserRepository } from '../ports/user.repository';
import { MAX_LIMIT, type CursorPage, type CursorParams } from '../ports/pagination';

export class ListUsersUseCase {
  constructor(private readonly userRepository: UserRepository) {}

  async execute(params: CursorParams): Promise<CursorPage<User>> {
    const limit = Math.min(Math.max(params.limit, 1), MAX_LIMIT);
    return this.userRepository.list({ ...params, limit });
  }
}
