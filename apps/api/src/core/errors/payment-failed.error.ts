import { DomainError } from './domain-error';

export class PaymentFailedError extends DomainError {
  constructor(detail: string) {
    super(`Paiement échoué : ${detail}`, 'PAYMENT.FAILED');
    this.name = 'PaymentFailedError';
  }
}
