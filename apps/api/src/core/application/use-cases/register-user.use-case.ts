import { NotFoundError } from '../../errors/domain-error';
import { User, UserRole } from '../../domain/user.entity';
import {
  DOMAIN_EVENT_TYPES,
  type DomainEventPublisher,
} from '../ports/domain-event-publisher';
import type { TenantRepository } from '../ports/tenant.repository';
import type { TransactionManager } from '../ports/transaction-manager';
import type { UserRepository } from '../ports/user.repository';

export class RegisterUserUseCase {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly tenantRepository: TenantRepository,
    private readonly domainEventPublisher: DomainEventPublisher,
    private readonly transactionManager: TransactionManager,
  ) {}

  async execute(input: {
    tenantId: string;
    email: string;
    displayName: string;
  }): Promise<User> {
    const tenant = await this.tenantRepository.findById({
      tenantId: input.tenantId,
    });
    if (!tenant) {
      throw new NotFoundError('Tenant', input.tenantId);
    }

    const existing = await this.userRepository.findByEmail({
      tenantId: input.tenantId,
      email: input.email,
    });
    if (existing) {
      return existing;
    }

    const count = await this.userRepository.countByTenant({
      tenantId: input.tenantId,
    });

    return this.transactionManager.runInTransaction(async () => {
      const user = await this.userRepository.create({
        tenantId: input.tenantId,
        email: input.email,
        displayName: input.displayName,
        role: count === 0 ? UserRole.Owner : UserRole.Member,
      });

      await this.domainEventPublisher.publish({
        type: DOMAIN_EVENT_TYPES.USER_REGISTERED,
        tenantId: input.tenantId,
        occurredAt: new Date().toISOString(),
        payload: { userId: user.id, email: user.email, role: user.role },
      });

      return user;
    });
  }
}
