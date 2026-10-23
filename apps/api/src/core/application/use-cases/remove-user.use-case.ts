import { UserRole } from '../../domain/user.entity';
import { UserRolePolicy } from '../../domain/user-role-policy';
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

    const target = await this.userRepository.findById({
      tenantId: input.tenantId,
      id: input.userId,
    });
    if (!target) {
      throw new NotFoundError('User', input.userId);
    }

    target.assertCanBeRemovedBy(actor);

    if (target.role === UserRole.Owner) {
      const ownerCount = await this.userRepository.countOwnersByTenant({
        tenantId: input.tenantId,
      });
      UserRolePolicy.assertCanRemove(target.role, ownerCount);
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
