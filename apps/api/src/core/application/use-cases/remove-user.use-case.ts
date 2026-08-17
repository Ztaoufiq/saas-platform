import { UserRole } from '../../domain/user.entity';
import { ForbiddenError, NotFoundError } from '../../errors/domain-error';
import type { AuditGateway } from '../ports/audit-gateway';
import type { UserRepository } from '../ports/user.repository';

export class RemoveUserUseCase {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly auditGateway: AuditGateway,
  ) {}

  async execute(input: {
    tenantId: string;
    actorId: string;
    userId: string;
  }): Promise<void> {
    const actor = await this.userRepository.findById({
      tenantId: input.tenantId,
      id: input.actorId,
    });
    if (!actor) {
      throw new ForbiddenError('User', 'Acteur introuvable');
    }

    if (actor.role !== UserRole.Owner && actor.role !== UserRole.Admin) {
      throw new ForbiddenError(
        'User',
        'Seul un owner ou un admin peut retirer des membres',
      );
    }

    const target = await this.userRepository.findById({
      tenantId: input.tenantId,
      id: input.userId,
    });
    if (!target) {
      throw new NotFoundError('User', input.userId);
    }

    if (input.actorId === input.userId) {
      throw new ForbiddenError('User', 'Impossible de se retirer soi-même');
    }

    if (target.role === UserRole.Owner && actor.role !== UserRole.Owner) {
      throw new ForbiddenError('User', 'Un admin ne peut pas retirer un owner');
    }

    await this.userRepository.delete({
      tenantId: input.tenantId,
      id: input.userId,
    });

    await this.auditGateway.emit({
      tenantId: input.tenantId,
      actorId: input.actorId,
      action: 'REMOVE',
      resource: 'user',
      payload: { targetId: input.userId },
    });
  }
}
