import type { ConfigService } from '@nestjs/config';
import { assertEmailConfigSafeInStrictEnv } from './email-config.guard';
import { Environment } from './env.validation';

function configWith(values: {
  nodeEnv?: Environment | string;
  provider?: string | undefined;
  sesFromAddress?: string;
}): ConfigService {
  return {
    get: (key: string, defaultValue?: unknown) => {
      if (key === 'NODE_ENV') {
        return values.nodeEnv ?? (defaultValue as string);
      }
      if (key === 'email.provider') {
        return values.provider ?? defaultValue;
      }
      if (key === 'email.ses.fromAddress') {
        return values.sesFromAddress ?? defaultValue;
      }
      return defaultValue;
    },
  } as ConfigService;
}

describe('assertEmailConfigSafeInStrictEnv', () => {
  it('throws when EMAIL_PROVIDER is missing in production', () => {
    expect(() =>
      assertEmailConfigSafeInStrictEnv(
        configWith({ nodeEnv: Environment.Production }),
      ),
    ).toThrow('EMAIL_PROVIDER est obligatoire en production/staging');
  });

  it('throws when EMAIL_PROVIDER is empty in staging', () => {
    expect(() =>
      assertEmailConfigSafeInStrictEnv(
        configWith({ nodeEnv: Environment.Staging, provider: '   ' }),
      ),
    ).toThrow('EMAIL_PROVIDER est obligatoire en production/staging');
  });

  it.each(['smtp', 'logger'])(
    'rejects EMAIL_PROVIDER=%s in production',
    (provider) => {
      expect(() =>
        assertEmailConfigSafeInStrictEnv(
          configWith({
            nodeEnv: Environment.Production,
            provider,
            sesFromAddress: 'noreply@example.com',
          }),
        ),
      ).toThrow('interdit en production/staging');
    },
  );

  it('throws when SES is selected without SES_FROM in production', () => {
    expect(() =>
      assertEmailConfigSafeInStrictEnv(
        configWith({
          nodeEnv: Environment.Production,
          provider: 'ses',
          sesFromAddress: '   ',
        }),
      ),
    ).toThrow('SES_FROM est obligatoire en production/staging');
  });

  it('throws when SES is selected without SES_FROM in staging', () => {
    expect(() =>
      assertEmailConfigSafeInStrictEnv(
        configWith({
          nodeEnv: Environment.Staging,
          provider: 'ses',
          sesFromAddress: '',
        }),
      ),
    ).toThrow('SES_FROM est obligatoire en production/staging');
  });

  it('allows SES with SES_FROM in production', () => {
    expect(() =>
      assertEmailConfigSafeInStrictEnv(
        configWith({
          nodeEnv: Environment.Production,
          provider: 'ses',
          sesFromAddress: 'noreply@example.com',
        }),
      ),
    ).not.toThrow();
  });

  it('allows SES with SES_FROM in staging', () => {
    expect(() =>
      assertEmailConfigSafeInStrictEnv(
        configWith({
          nodeEnv: Environment.Staging,
          provider: 'ses',
          sesFromAddress: 'noreply@example.com',
        }),
      ),
    ).not.toThrow();
  });

  it('allows the legacy fallback (no provider) in development', () => {
    expect(() =>
      assertEmailConfigSafeInStrictEnv(
        configWith({ nodeEnv: Environment.Development }),
      ),
    ).not.toThrow();
  });

  it('allows SMTP and logger providers in dev/test', () => {
    for (const provider of ['smtp', 'logger']) {
      expect(() =>
        assertEmailConfigSafeInStrictEnv(
          configWith({ nodeEnv: Environment.Test, provider }),
        ),
      ).not.toThrow();
    }
  });

  it('throws when SES is explicitly selected without SES_FROM in dev/test', () => {
    expect(() =>
      assertEmailConfigSafeInStrictEnv(
        configWith({ nodeEnv: Environment.Development, provider: 'ses' }),
      ),
    ).toThrow('SES_FROM est obligatoire lorsque EMAIL_PROVIDER=ses');
  });

  it('allows SES with SES_FROM in development', () => {
    expect(() =>
      assertEmailConfigSafeInStrictEnv(
        configWith({
          nodeEnv: Environment.Development,
          provider: 'ses',
          sesFromAddress: 'noreply@example.com',
        }),
      ),
    ).not.toThrow();
  });
});
