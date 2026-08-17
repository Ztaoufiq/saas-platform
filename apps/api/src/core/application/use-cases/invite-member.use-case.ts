import { User, UserRole } from '../../domain/user.entity';
import { ForbiddenError, NotFoundError } from '../../errors/domain-error';
import type { AuditGateway } from '../ports/audit-gateway';
import type { EmailQueue } from '../ports/email-queue';
import type { UserRepository } from '../ports/user.repository';

export class InviteMemberUseCase {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly emailQueue: EmailQueue,
    private readonly auditGateway: AuditGateway,
  ) {}

  async execute(input: {
    tenantId: string;
    actorId: string;
    userId: string;
    invitedByEmail: string;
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
        'Seul un owner ou un admin peut inviter des membres',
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
      throw new ForbiddenError(
        'User',
        "Impossible de s'envoyer une invitation à soi-même",
      );
    }

    await this.emailQueue.enqueue({
      to: target.email,
      subject: 'Invitation — SaaS Plateforme',
      text: `Bonjour ${target.displayName},\n\n${input.invitedByEmail} vous invite à rejoindre l'espace de travail SaaS Plateforme.\n\nPour vous connecter, rendez-vous sur http://localhost:3000/login.\n\nL'équipe SaaS Plateforme`,
    });

    await this.auditGateway.emit({
      tenantId: input.tenantId,
      actorId: input.actorId,
      action: 'INVITE',
      resource: 'user',
      payload: { targetId: input.userId, to: target.email },
    });

    return target;
  }
}
