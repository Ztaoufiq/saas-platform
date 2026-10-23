import { User, UserRole } from '../../domain/user.entity';
import { UserRolePolicy } from '../../domain/user-role-policy';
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

    const target = await this.userRepository.findById({
      tenantId: input.tenantId,
      id: input.userId,
    });
    if (!target) {
      throw new NotFoundError('User', input.userId);
    }

    const roleChanged = target.role !== input.role;
    if (target.role === UserRole.Owner && input.role !== UserRole.Owner) {
      const ownerCount = await this.userRepository.countOwnersByTenant({
        tenantId: input.tenantId,
      });
      UserRolePolicy.assertCanDemote(target.role, input.role, ownerCount);
    }

    target.changeRoleBy(actor, input.role);

    let saved: User;
    if (roleChanged) {
      saved = await this.userRepository.save(target);
    } else {
      saved = target;
    }

    await this.auditGateway.emit({
      tenantId: input.tenantId,
      actorId: input.actorId,
      action: 'UPDATE_ROLE',
      resource: 'user',
      payload: { targetId: input.userId, role: input.role },
    });

    return saved;
  }
}
