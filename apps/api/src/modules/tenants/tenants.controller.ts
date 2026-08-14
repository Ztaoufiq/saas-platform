import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CreateTenantUseCase } from '../../core/application/use-cases/create-tenant.use-case';
import { GetTenantUseCase } from '../../core/application/use-cases/get-tenant.use-case';
import { NotFoundError } from '../../core/errors/domain-error';
import { TenantGuard } from '../../common/tenancy/tenant.guard';
import { CurrentUser } from '../../infra/auth/current-user.decorator';
import type { AuthenticatedUser } from '../../infra/auth/current-user.decorator';
import { JwtAuthGuard } from '../../infra/auth/jwt-auth.guard';
import { CreateTenantDto } from './dto/create-tenant.dto';

@ApiTags('tenants')
@ApiBearerAuth()
@Controller('tenants')
export class TenantsController {
  constructor(
    private readonly createTenant: CreateTenantUseCase,
    private readonly getTenant: GetTenantUseCase,
  ) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  create(@Body() dto: CreateTenantDto) {
    return this.createTenant.execute(dto);
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard, TenantGuard)
  get(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    if (user.tenantId !== id) {
      throw new NotFoundError('Tenant', id);
    }
    return this.getTenant.execute(id);
  }
}
