export class DomainError extends Error {
  constructor(
    message: string,
    public readonly code: string,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}

export class NotFoundError extends DomainError {
  constructor(entity: string, id: string) {
    super(`${entity} introuvable : ${id}`, `${entity}.NOT_FOUND`);
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends DomainError {
  constructor(entity: string, detail: string) {
    super(`Conflit ${entity} : ${detail}`, `${entity}.CONFLICT`);
    this.name = 'ConflictError';
  }
}

export class ForbiddenError extends DomainError {
  constructor(entity: string, message: string) {
    super(message, `${entity}.FORBIDDEN`);
    this.name = 'ForbiddenError';
  }
}
