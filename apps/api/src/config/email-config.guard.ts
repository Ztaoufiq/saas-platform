import { ConfigService } from '@nestjs/config';
import { EmailProvider } from './email-provider';
import { Environment } from './env.validation';

// Environments where SES is mandatory. SMTP and logger are dev/test only.
const STRICT_EMAIL_ENVIRONMENTS: ReadonlySet<Environment> = new Set([
  Environment.Production,
  Environment.Staging,
]);

/**
 * Fails the bootstrap when the email configuration is unsafe for the
 * environment.
 *
 * Production/staging require an explicit `EMAIL_PROVIDER=ses` with a non-empty
 * `SES_FROM`. Development/test keep the legacy fallback (SMTP host or logger),
 * but an explicitly selected `ses` provider still requires an address so a
 * misconfiguration cannot silently fall back to the logger.
 */
export function assertEmailConfigSafeInStrictEnv(config: ConfigService): void {
  const nodeEnv = config.get<Environment | string>(
    'NODE_ENV',
    Environment.Development,
  );
  const provider = config.get<string | undefined>('email.provider');
  const sesFromAddress = config.get<string>('email.ses.fromAddress', '');

  const normalizedProvider = (provider ?? '').trim().toLowerCase();
  const hasSesFromAddress = (sesFromAddress ?? '').trim().length > 0;

  if (STRICT_EMAIL_ENVIRONMENTS.has(nodeEnv as Environment)) {
    if (normalizedProvider.length === 0) {
      throw new Error(
        'EMAIL_PROVIDER est obligatoire en production/staging (valeur autorisée : "ses")',
      );
    }
    if (normalizedProvider !== EmailProvider.Ses) {
      throw new Error(
        `EMAIL_PROVIDER="${provider}" interdit en production/staging : "ses" obligatoire`,
      );
    }
    if (!hasSesFromAddress) {
      throw new Error(
        'SES_FROM est obligatoire en production/staging lorsque EMAIL_PROVIDER=ses',
      );
    }
    return;
  }

  // Dev/test: only enforce the address when SES is explicitly selected.
  if (normalizedProvider === EmailProvider.Ses && !hasSesFromAddress) {
    throw new Error(
      'SES_FROM est obligatoire lorsque EMAIL_PROVIDER=ses',
    );
  }
}
