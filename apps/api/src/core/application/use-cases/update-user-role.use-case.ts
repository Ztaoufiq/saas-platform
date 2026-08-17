import { User, UserRole } from '../../domain/user.entity';
import { ForbiddenError, NotFoundError } from '../../errors/domain-error';
import type { AuditGateway } from '../ports/audit-gateway';
import type { UserRepository } from '../ports/user.repository';

export class UpdateUserRoleUseCase {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly auditGateway: AuditGateway,
  ) {}

  async execute(input: {
    tenantId: string;
    actorId: string;
    userId: string;
    role: UserRole;
  }): Promise<User> {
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
        'Seul un owner ou un admin peut modifier les rôles',
      );
    }

    if (input.actorId === input.userId) {
      throw new ForbiddenError(
        'User',
        'Impossible de modifier son propre rôle',
      );
    }

    const target = await this.userRepository.findById({
      tenantId: input.tenantId,
      id: input.userId,
    });
    if (!target) {
      throw new NotFoundError('User', input.userId);
    }

    if (target.role === UserRole.Owner && actor.role !== UserRole.Owner) {
      throw new ForbiddenError('User', 'Un admin ne peut pas modifier un owner');
    }

    if (input.role === UserRole.Owner && actor.role !== UserRole.Owner) {
      throw new ForbiddenError(
        'User',
        'Un admin ne peut pas attribuer le rôle owner',
      );
    }

    const updated = await this.userRepository.updateRole({
      tenantId: input.tenantId,
      id: input.userId,
      role: input.role,
    });
    if (!updated) {
      throw new NotFoundError('User', input.userId);
    }

    await this.auditGateway.emit({
      tenantId: input.tenantId,
      actorId: input.actorId,
      action: 'UPDATE_ROLE',
      resource: 'user',
      payload: { targetId: input.userId, role: input.role },
    });

    return updated;
  }
}
