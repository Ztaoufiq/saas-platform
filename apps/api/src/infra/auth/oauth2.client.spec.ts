import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OAuth2Client } from './oauth2.client';

function createConfig(values: Record<string, string>): ConfigService {
  return {
    get: (key: string, fallback?: unknown) => values[key] ?? fallback,
  } as unknown as ConfigService;
}

describe('OAuth2Client', () => {
  const configValues = {
    'oauth.authorizationUrl': 'https://github.com/login/oauth/authorize',
    'oauth.clientId': 'client-123',
    'oauth.redirectUri': 'http://localhost:3001/api/v1/auth/oauth/callback',
  };

  describe('getAuthorizationUrl', () => {
    it('builds the authorization URL with client_id and expected params', () => {
      const client = new OAuth2Client(createConfig(configValues));

      const url = client.getAuthorizationUrl('state-abc');

      expect(url).toBe(
        'https://github.com/login/oauth/authorize?client_id=client-123&redirect_uri=http%3A%2F%2Flocalhost%3A3001%2Fapi%2Fv1%2Fauth%2Foauth%2Fcallback&response_type=code&scope=user%3Aemail&state=state-abc',
      );
      expect(url).toContain('client_id=client-123');
      expect(url).toContain('redirect_uri=');
      expect(url).toContain('response_type=code');
      expect(url).toContain('scope=user%3Aemail');
      expect(url).toContain('state=state-abc');
    });

    it('throws ServiceUnavailableException when clientId is missing', () => {
      const client = new OAuth2Client(
        createConfig({
          'oauth.authorizationUrl': 'https://github.com/login/oauth/authorize',
          'oauth.redirectUri': 'http://localhost:3001/api/v1/auth/oauth/callback',
        }),
      );

      expect(() => client.getAuthorizationUrl('state-abc')).toThrow(
        ServiceUnavailableException,
      );
      expect(() => client.getAuthorizationUrl('state-abc')).toThrow(
        "OAuth2 non configuré : la variable d'environnement OAUTH_CLIENT_ID est absente ou vide",
      );
    });

    it('throws ServiceUnavailableException when clientId is empty', () => {
      const client = new OAuth2Client(
        createConfig({
          ...configValues,
          'oauth.clientId': '',
        }),
      );

      expect(() => client.getAuthorizationUrl('state-abc')).toThrow(
        ServiceUnavailableException,
      );
      expect(() => client.getAuthorizationUrl('state-abc')).toThrow(
        "OAuth2 non configuré : la variable d'environnement OAUTH_CLIENT_ID est absente ou vide",
      );
    });

    it('throws ServiceUnavailableException when clientId is only whitespace', () => {
      const client = new OAuth2Client(
        createConfig({
          ...configValues,
          'oauth.clientId': '   ',
        }),
      );

      expect(() => client.getAuthorizationUrl('state-abc')).toThrow(
        ServiceUnavailableException,
      );
      expect(() => client.getAuthorizationUrl('state-abc')).toThrow(
        "OAuth2 non configuré : la variable d'environnement OAUTH_CLIENT_ID est absente ou vide",
      );
    });
  });
});
