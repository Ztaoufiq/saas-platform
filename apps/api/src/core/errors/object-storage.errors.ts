import { DomainError } from './domain-error';

export class InvalidObjectStorageKeyError extends DomainError {
  constructor(detail: string) {
    super(
      `Clé de stockage objet invalide : ${detail}`,
      'OBJECT_STORAGE.INVALID_KEY',
    );
    this.name = 'InvalidObjectStorageKeyError';
  }
}

export class InvalidObjectStorageRequestError extends DomainError {
  constructor(detail: string) {
    super(
      `Requête de stockage objet invalide : ${detail}`,
      'OBJECT_STORAGE.INVALID_REQUEST',
    );
    this.name = 'InvalidObjectStorageRequestError';
  }
}
