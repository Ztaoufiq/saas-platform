/**
 * Supported transactional email providers.
 *
 * `ses` is the only provider allowed in production/staging. `smtp` and
 * `logger` remain available for development/test.
 */
export enum EmailProvider {
  Ses = 'ses',
  Smtp = 'smtp',
  Logger = 'logger',
}

/**
 * Normalizes an email provider env value (trim + lowercase). Empty or
 * unrecognized values return `undefined` so the caller can apply the
 * environment-specific default.
 */
export function normalizeEmailProvider(
  value: string | undefined,
): EmailProvider | undefined {
  switch ((value ?? '').trim().toLowerCase()) {
    case EmailProvider.Ses:
      return EmailProvider.Ses;
    case EmailProvider.Smtp:
      return EmailProvider.Smtp;
    case EmailProvider.Logger:
      return EmailProvider.Logger;
    default:
      return undefined;
  }
}
