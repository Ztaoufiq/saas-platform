import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConflictError } from '../../../core/errors/domain-error';
import { SubscriptionNotFoundError } from '../../../core/errors/subscription-not-found.error';
import type {
  FindSubscriptionByStripeIdParams,
  FindSubscriptionParams,
  ListSubscriptionsParams,
  SubscriptionRepository,
} from '../../../core/application/ports/subscription.repository';
import {
  Subscription,
  SubscriptionStatus,
} from '../../../core/domain/subscription.entity';
import {
  SubscriptionEntity,
  SubscriptionStatusColumn,
} from './subscription.entity';
import { TransactionContextStorage } from './transaction-context';

const STATUS_TO_COLUMN: Record<
  SubscriptionStatus,
  SubscriptionStatusColumn
> = {
  [SubscriptionStatus.ACTIVE]: SubscriptionStatusColumn.ACTIVE,
  [SubscriptionStatus.PAST_DUE]: SubscriptionStatusColumn.PAST_DUE,
  [SubscriptionStatus.CANCELLED]: SubscriptionStatusColumn.CANCELLED,
  [SubscriptionStatus.INCOMPLETE]: SubscriptionStatusColumn.INCOMPLETE,
};

const COLUMN_TO_STATUS: Record<
  SubscriptionStatusColumn,
  SubscriptionStatus
> = {
  [SubscriptionStatusColumn.ACTIVE]: SubscriptionStatus.ACTIVE,
  [SubscriptionStatusColumn.PAST_DUE]: SubscriptionStatus.PAST_DUE,
  [SubscriptionStatusColumn.CANCELLED]: SubscriptionStatus.CANCELLED,
  [SubscriptionStatusColumn.INCOMPLETE]: SubscriptionStatus.INCOMPLETE,
};

@Injectable()
export class TypeOrmSubscriptionRepository implements SubscriptionRepository {
  constructor(
    @InjectRepository(SubscriptionEntity)
    private readonly repo: Repository<SubscriptionEntity>,
    @Inject(TransactionContextStorage)
    private readonly context: TransactionContextStorage,
  ) {}

  private manager(): Repository<SubscriptionEntity> {
    const active = this.context.getActiveManager();
    return active ? active.getRepository(SubscriptionEntity) : this.repo;
  }

  async findById(params: FindSubscriptionParams): Promise<Subscription | null> {
    const row = await this.manager().findOne({
      where: { id: params.id, tenantId: params.tenantId },
    });
    return row ? this.toDomain(row) : null;
  }

  async findByStripeId(
    params: FindSubscriptionByStripeIdParams,
  ): Promise<Subscription | null> {
    const row = await this.manager().findOne({
      where: { stripeSubscriptionId: params.stripeSubscriptionId },
    });
    return row ? this.toDomain(row) : null;
  }

  async list(params: ListSubscriptionsParams): Promise<Subscription[]> {
    const rows = await this.manager().find({
      where: { tenantId: params.tenantId },
      order: { createdAt: 'DESC' },
    });
    return rows.map((row) => this.toDomain(row));
  }

  async save(subscription: Subscription): Promise<Subscription> {
    const manager = this.manager();

    if (subscription.version === 0) {
      await manager.insert({
        id: subscription.id,
        tenantId: subscription.tenantId,
        stripeSubscriptionId: subscription.stripeSubscriptionId,
        stripeCustomerId: subscription.stripeCustomerId,
        planId: subscription.planId,
        status: STATUS_TO_COLUMN[subscription.status],
        currentPeriodStart: subscription.currentPeriodStart,
        currentPeriodEnd: subscription.currentPeriodEnd,
        version: 1,
        createdAt: subscription.createdAt,
        updatedAt: subscription.updatedAt,
      });
    } else {
      const result = await manager.update(
        {
          id: subscription.id,
          tenantId: subscription.tenantId,
          version: subscription.version,
        },
        {
          stripeSubscriptionId: subscription.stripeSubscriptionId,
          stripeCustomerId: subscription.stripeCustomerId,
          status: STATUS_TO_COLUMN[subscription.status],
          currentPeriodStart: subscription.currentPeriodStart,
          currentPeriodEnd: subscription.currentPeriodEnd,
          version: subscription.version + 1,
          updatedAt: subscription.updatedAt,
        },
      );

      // `affected === 0` means the (id, tenantId, version) tuple did not
      // match: an optimistic-lock conflict, or a row that is not visible in
      // this tenant. We fail closed and never leak existence.
      if (result.affected === 0) {
        throw new ConflictError(
          'SUBSCRIPTION',
          'modification concurrente détectée',
        );
      }
    }

    const saved = await manager.findOne({
      where: { id: subscription.id, tenantId: subscription.tenantId },
    });
    if (!saved) {
      throw new SubscriptionNotFoundError(subscription.id);
    }
    return this.toDomain(saved);
  }

  private toDomain(row: SubscriptionEntity): Subscription {
    return Subscription.create({
      id: row.id,
      tenantId: row.tenantId,
      stripeSubscriptionId: row.stripeSubscriptionId,
      stripeCustomerId: row.stripeCustomerId,
      planId: row.planId,
      status: COLUMN_TO_STATUS[row.status],
      currentPeriodStart: row.currentPeriodStart,
      currentPeriodEnd: row.currentPeriodEnd,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      version: row.version,
    });
  }
}
