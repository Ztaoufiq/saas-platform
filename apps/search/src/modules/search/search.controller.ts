import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../../common/guards/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { JwtVerifyingGuard } from '../../common/tenancy/jwt-verifying.guard';
import { TenantId } from '../../common/tenancy/tenant.decorator';
import { TenantGuard } from '../../common/tenancy/tenant.guard';
import { DeleteIndexedResourceUseCase } from '../../core/application/use-cases/delete-indexed-resource.use-case';
import { ReconcileIndexUseCase } from '../../core/application/use-cases/reconcile-index.use-case';
import { SearchUseCase } from '../../core/application/use-cases/search.use-case';
import { DeleteResourceDto } from './dto/delete-resource.dto';
import { ReindexDto } from './dto/reindex.dto';
import { SearchQueryDto } from './dto/search-query.dto';
import {
  ReconcileResponseDto,
  SearchResponseDto,
} from './dto/search-response.dto';

@ApiTags('search')
@ApiBearerAuth()
@Controller('search')
@UseGuards(JwtVerifyingGuard, TenantGuard, RolesGuard)
export class SearchController {
  constructor(
    private readonly searchUseCase: SearchUseCase,
    private readonly reconcileUseCase: ReconcileIndexUseCase,
    private readonly deleteUseCase: DeleteIndexedResourceUseCase,
  ) {}

  @Get()
  @ApiOperation({
    summary:
      'Recherche multi-ressources tenant-scoped (users, projects, invoices, subscriptions)',
  })
  @ApiResponse({ status: HttpStatus.OK, type: SearchResponseDto })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'JWT invalide' })
  search(
    @Query() query: SearchQueryDto,
    @TenantId() tenantId?: string,
  ): Promise<SearchResponseDto> {
    return this.searchUseCase.execute({
      tenantId: tenantId ?? '',
      query: query.q,
      limit: query.limit,
      from: query.from,
    });
  }

  @Post('reindex')
  @HttpCode(HttpStatus.OK)
  @Roles('owner', 'admin')
  @ApiOperation({
    summary:
      'Réconciliation de l’index du tenant contre la source de vérité (RBAC owner/admin)',
  })
  @ApiResponse({ status: HttpStatus.OK, type: ReconcileResponseDto })
  async reindex(
    @Body() body: ReindexDto,
    @TenantId() tenantId?: string,
  ): Promise<ReconcileResponseDto> {
    const result = await this.reconcileUseCase.execute({
      tenantId: tenantId ?? '',
      limit: body.limit,
    });
    return { scanned: result.scanned, repaired: result.repaired };
  }

  @Delete('resources')
  @Roles('owner', 'admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Retire une ressource du tenant de l’index (RBAC owner/admin ; idempotent)',
  })
  @ApiResponse({ status: HttpStatus.NO_CONTENT, description: 'Ressource retirée' })
  async removeResource(
    @Body() body: DeleteResourceDto,
    @TenantId() tenantId?: string,
  ): Promise<void> {
    await this.deleteUseCase.execute({
      tenantId: tenantId ?? '',
      resourceType: body.resourceType,
      resourceId: body.resourceId,
    });
  }
}