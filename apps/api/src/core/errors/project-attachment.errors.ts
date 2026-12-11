import { DomainError } from './domain-error';

/**
 * The uploaded object is missing from object storage, so a PENDING attachment
 * cannot be activated. This is a state conflict (upload not completed), not a
 * missing database row.
 */
export class ProjectAttachmentObjectMissingError extends DomainError {
  constructor(attachmentId: string) {
    super(
      `Objet de pièce jointe projet introuvable : ${attachmentId}`,
      'PROJECT_ATTACHMENT.OBJECT_MISSING',
    );
    this.name = 'ProjectAttachmentObjectMissingError';
  }
}

/**
 * The stored object metadata (size/content type) does not match the PENDING
 * attachment declaration; activation is refused to avoid persisting a
 * corrupted attachment.
 */
export class ProjectAttachmentIntegrityError extends DomainError {
  constructor(detail: string) {
    super(`Pièce jointe de projet incohérente : ${detail}`, 'PROJECT_ATTACHMENT.INTEGRITY');
    this.name = 'ProjectAttachmentIntegrityError';
  }
}
