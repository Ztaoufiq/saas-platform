import { DomainError } from './domain-error';

export class SearchIndexError extends DomainError {
  constructor(message: string, cause?: unknown) {
    super(message, 'SEARCH_INDEX.ERROR');
    this.name = 'SearchIndexError';
    this.cause = cause;
  }
}