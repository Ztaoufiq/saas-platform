import { User } from '../../domain/user.entity';
import type { UserRepository } from '../ports/user.repository';

export class ListUsersUseCase {
  constructor(private readonly userRepository: UserRepository) {}

  async execute(input: { tenantId: string }): Promise<User[]> {
    return this.userRepository.list(input);
  }
}
