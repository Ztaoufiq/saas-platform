import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import {
  CreateSubscriptionParams,
  FindSubscriptionByStripeIdParams,
  FindSubscriptionParams,
  ListSubscriptionsParams,
  SubscriptionRepository,
  UpdateSubscriptionStatusParams,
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

  async create(params: CreateSubscriptionParams): Promise<Subscription> {
    const manager = this.manager();
    const row = await manager.save(
      manager.create({
        id: randomUUID(),
        tenantId: params.tenantId,
        planId: params.planId,
        stripeCustomerId: params.stripeCustomerId,
      }),
    );
    return this.toDomain(row);
  }

  async updateStatus(
    params: UpdateSubscriptionStatusParams,
  ): Promise<Subscription> {
    const manager = this.manager();
    await manager.update(
      { id: params.id, tenantId: params.tenantId },
      {
        status: STATUS_TO_COLUMN[params.status],
        currentPeriodStart: params.currentPeriodStart,
        currentPeriodEnd: params.currentPeriodEnd,
      },
    );
    const row = await manager.findOne({
      where: { id: params.id, tenantId: params.tenantId },
    });
    if (!row) {
      throw new Error(`Subscription ${params.id} not found after update`);
    }
    return this.toDomain(row);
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
    });
  }
}
