import { NotFoundError } from './domain-error';

export class SubscriptionNotFoundError extends NotFoundError {
  constructor(id: string) {
    super('SUBSCRIPTION', id);
    this.name = 'SubscriptionNotFoundError';
  }
}
