import { DomainError } from './domain-error';

export class InvoiceNotFoundError extends DomainError {
  constructor(id: string) {
    super(`Facture introuvable : ${id}`, 'INVOICE.NOT_FOUND');
    this.name = 'InvoiceNotFoundError';
  }
}
