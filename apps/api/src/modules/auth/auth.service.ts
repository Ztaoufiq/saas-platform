import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ConflictError } from '../../core/errors/domain-error';
import { CreateTenantUseCase } from '../../core/application/use-cases/create-tenant.use-case';
import { GetTenantBySlugUseCase } from '../../core/application/use-cases/get-tenant-by-slug.use-case';
import { RegisterUserUseCase } from '../../core/application/use-cases/register-user.use-case';
import { OAuth2Client } from '../../infra/auth/oauth2.client';
import type { AuthResult } from '../../core/application/ports/auth-result';

export type { AuthResult };

@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly oauthClient: OAuth2Client,
    private readonly createTenant: CreateTenantUseCase,
    private readonly getTenantBySlug: GetTenantBySlugUseCase,
    private readonly registerUser: RegisterUserUseCase,
    private readonly config: ConfigService,
  ) {}

  getOAuthAuthorizationUrl(state: string): string {
    return this.oauthClient.getAuthorizationUrl(state);
  }

  async handleOAuthCallback(code: string): Promise<AuthResult> {
    const tokens = await this.oauthClient.exchangeCode(code);
    const profile = await this.oauthClient.getUserProfile(tokens.accessToken);

    const slug =
      profile.email.split('@')[0]?.replace(/[^a-z0-9-]/gi, '').toLowerCase() ??
      'user';

    const tenantId = await this.resolveTenant(profile.displayName, slug);
    const user = await this.registerUser.execute({
      tenantId,
      email: profile.email,
      displayName: profile.displayName,
    });

    return this.issueTokens(user.id, user.tenantId, user.email, user.role);
  }

  private async resolveTenant(name: string, slug: string): Promise<string> {
    try {
      const tenant = await this.createTenant.execute({ name, slug });
      return tenant.id;
    } catch (error) {
      if (error instanceof ConflictError) {
        const existing = await this.getTenantBySlug.execute(slug);
        return existing.id;
      }
      throw error;
    }
  }

  private issueTokens(
    userId: string,
    tenantId: string,
    email: string,
    role: string,
  ): AuthResult {
    const payload = { sub: userId, tenantId, email, role };
    const accessToken = this.jwtService.sign(payload);
    const expiresIn = this.config.get<string>('jwt.expiresIn', '15m');

    return {
      accessToken,
      expiresIn: this.parseExpiry(expiresIn),
      user: { id: userId, tenantId, email, role },
    };
  }

  private parseExpiry(value: string): number {
    const match = /^(\d+)([smhd])$/.exec(value);
    if (!match) return 900;
    const amount = Number(match[1]);
    const unit = match[2] as string;
    const secondsPerUnit: Record<string, number> = {
      s: 1,
      m: 60,
      h: 3600,
      d: 86400,
    };
    return amount * secondsPerUnit[unit]!;
  }
}
