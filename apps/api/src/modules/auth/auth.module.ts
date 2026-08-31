import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule, type JwtModuleOptions } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';

type JwtExpiresIn = NonNullable<JwtModuleOptions['signOptions']>['expiresIn'];
import { TENANT_REPOSITORY } from '../../core/application/ports/tenant.repository';
import type { TenantRepository } from '../../core/application/ports/tenant.repository';
import { USER_REPOSITORY } from '../../core/application/ports/user.repository';
import type { UserRepository } from '../../core/application/ports/user.repository';
import { CreateTenantUseCase } from '../../core/application/use-cases/create-tenant.use-case';
import { GetTenantBySlugUseCase } from '../../core/application/use-cases/get-tenant-by-slug.use-case';
import { RegisterUserUseCase } from '../../core/application/use-cases/register-user.use-case';
import { RotateRefreshTokenUseCase } from '../../core/application/use-cases/rotate-refresh-token.use-case';
import { REFRESH_TOKEN_STORE } from '../../core/application/ports/refresh-token.store';
import type { RefreshTokenStore } from '../../core/application/ports/refresh-token.store';
import { TRANSACTION_MANAGER } from '../../core/application/ports/transaction-manager';
import type { TransactionManager } from '../../core/application/ports/transaction-manager';
import { JwtStrategy } from '../../infra/auth/jwt.strategy';
import { OAuth2Client } from '../../infra/auth/oauth2.client';
import { RedisCacheModule } from '../../infra/cache/redis-cache.module';
import { OAuthExchangeService } from '../../infra/cache/oauth-exchange.service';
import { RedisRefreshTokenStore } from '../../infra/cache/redis-refresh-token-store.service';
import { QueueModule } from '../../infra/queue/queue.module';
import { DOMAIN_EVENT_PUBLISHER } from '../../core/application/ports/domain-event-publisher';
import type { DomainEventPublisher } from '../../core/application/ports/domain-event-publisher';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Module({
  imports: [
    ConfigModule,
    PassportModule,
    RedisCacheModule,
    QueueModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService): JwtModuleOptions => ({
        secret: config.get<string>('jwt.secret'),
        signOptions: {
          expiresIn: config.get<JwtExpiresIn>(
            'jwt.expiresIn',
            '15m' as JwtExpiresIn,
          ),
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    OAuth2Client,
    JwtStrategy,
    OAuthExchangeService,
    {
      provide: REFRESH_TOKEN_STORE,
      useClass: RedisRefreshTokenStore,
    },
    {
      provide: RotateRefreshTokenUseCase,
      useFactory: (store: RefreshTokenStore, userRepo: UserRepository) =>
        new RotateRefreshTokenUseCase(store, userRepo),
      inject: [REFRESH_TOKEN_STORE, USER_REPOSITORY],
    },
    {
      provide: CreateTenantUseCase,
      useFactory: (repo: TenantRepository) => new CreateTenantUseCase(repo),
      inject: [TENANT_REPOSITORY],
    },
    {
      provide: GetTenantBySlugUseCase,
      useFactory: (repo: TenantRepository) =>
        new GetTenantBySlugUseCase(repo),
      inject: [TENANT_REPOSITORY],
    },
    {
      provide: RegisterUserUseCase,
      useFactory: (
        userRepo: UserRepository,
        tenantRepo: TenantRepository,
        events: DomainEventPublisher,
        tx: TransactionManager,
      ) => new RegisterUserUseCase(userRepo, tenantRepo, events, tx),
      inject: [
        USER_REPOSITORY,
        TENANT_REPOSITORY,
        DOMAIN_EVENT_PUBLISHER,
        TRANSACTION_MANAGER,
      ],
    },
  ],
  exports: [JwtModule],
})
export class AuthModule {}
