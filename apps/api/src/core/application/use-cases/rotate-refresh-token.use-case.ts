import { InvalidRefreshTokenError } from '../../errors/domain-error';
import type {
  RefreshTokenStore,
} from '../ports/refresh-token.store';
import type { UserRepository } from '../ports/user.repository';

export interface RotateRefreshTokenInput {
  refreshToken: string;
}

export interface RotatedUserIdentity {
  id: string;
  tenantId: string;
  email: string;
  role: string;
}

export interface RotateRefreshTokenResult {
  user: RotatedUserIdentity;
  tenantId: string;
}

export class RotateRefreshTokenUseCase {
  constructor(
    private readonly refreshTokenStore: RefreshTokenStore,
    private readonly userRepository: UserRepository,
  ) {}

  /**
   * Consumes a refresh token (one-time) and returns the user identity
   * reloaded from the repository so downstream JWT issuance carries fresh
   * claims (role may have changed since the token was issued).
   */
  async execute(input: RotateRefreshTokenInput): Promise<RotateRefreshTokenResult> {
    const data = await this.refreshTokenStore.consume(input.refreshToken);
    if (!data) {
      throw new InvalidRefreshTokenError();
    }

    const user = await this.userRepository.findById({
      tenantId: data.tenantId,
      id: data.userId,
    });

    if (!user || user.tenantId !== data.tenantId) {
      // Defense in depth: the tenant-scoped lookup already prevents
      // cross-tenant reads; revoke silently to kill the family of tokens.
      await this.refreshTokenStore.revoke(input.refreshToken);
      throw new InvalidRefreshTokenError();
    }

    return {
      user: {
        id: user.id,
        tenantId: user.tenantId,
        email: user.email,
        role: user.role,
      },
      tenantId: user.tenantId,
    };
  }
}
