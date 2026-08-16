import {
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface OAuthProfile {
  email: string;
  displayName: string;
  externalId: string;
}

export interface OAuthTokens {
  accessToken: string;
  refreshToken?: string;
}

@Injectable()
export class OAuth2Client {
  constructor(private readonly config: ConfigService) {}

  getAuthorizationUrl(state: string): string {
    const clientId = this.config.get<string>('oauth.clientId', '')?.trim();
    if (!clientId) {
      throw new ServiceUnavailableException(
        "OAuth2 non configuré : la variable d'environnement OAUTH_CLIENT_ID est absente ou vide",
      );
    }

    const base = this.config.get<string>('oauth.authorizationUrl', '');
    const redirectUri = this.config.get<string>('oauth.redirectUri', '');
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'user:email',
      state,
    });
    return `${base}?${params.toString()}`;
  }

  async exchangeCode(code: string): Promise<OAuthTokens> {
    const tokenUrl = this.config.get<string>('oauth.tokenUrl', '');
    const clientId = this.config.get<string>('oauth.clientId', '');
    const clientSecret = this.config.get<string>('oauth.clientSecret', '');
    const redirectUri = this.config.get<string>('oauth.redirectUri', '');

    const body = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      redirect_uri: redirectUri,
    });

    const response = await fetch(tokenUrl, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body,
    });

    const data = (await response.json()) as Record<string, string>;
    if (!response.ok || !data.access_token) {
      throw new UnauthorizedException('Échange de code OAuth2 échoué');
    }

    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
    };
  }

  async getUserProfile(accessToken: string): Promise<OAuthProfile> {
    const userInfoUrl = this.config.get<string>('oauth.userInfoUrl', '');
    const response = await fetch(userInfoUrl, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      throw new UnauthorizedException('Récupération du profil OAuth2 échouée');
    }

    const data = (await response.json()) as Record<string, string>;
    return {
      email: data.email ?? '',
      displayName: data.name ?? data.login ?? 'Utilisateur',
      externalId: data.id ?? data.login ?? '',
    };
  }
}
