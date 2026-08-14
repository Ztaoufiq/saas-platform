import { Module } from '@nestjs/common';
import { TENANT_REPOSITORY } from '../../core/application/ports/tenant.repository';
import type { TenantRepository } from '../../core/application/ports/tenant.repository';
import { CreateTenantUseCase } from '../../core/application/use-cases/create-tenant.use-case';
import { GetTenantUseCase } from '../../core/application/use-cases/get-tenant.use-case';
import { TenantsController } from './tenants.controller';

@Module({
  controllers: [TenantsController],
  providers: [
    {
      provide: CreateTenantUseCase,
      useFactory: (repo: TenantRepository) => new CreateTenantUseCase(repo),
      inject: [TENANT_REPOSITORY],
    },
    {
      provide: GetTenantUseCase,
      useFactory: (repo: TenantRepository) => new GetTenantUseCase(repo),
      inject: [TENANT_REPOSITORY],
    },
  ],
})
export class TenantsModule {}
