import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TenantGuard } from '../../common/tenancy/tenant.guard';
import { CreateProjectUseCase } from '../../core/application/use-cases/create-project.use-case';
import { DeleteProjectUseCase } from '../../core/application/use-cases/delete-project.use-case';
import { GetProjectUseCase } from '../../core/application/use-cases/get-project.use-case';
import { ListProjectsUseCase } from '../../core/application/use-cases/list-projects.use-case';
import { UpdateProjectUseCase } from '../../core/application/use-cases/update-project.use-case';
import { CurrentUser } from '../../infra/auth/current-user.decorator';
import type { AuthenticatedUser } from '../../infra/auth/current-user.decorator';
import { JwtAuthGuard } from '../../infra/auth/jwt-auth.guard';
import { CreateProjectDto } from './dto/create-project.dto';
import { ListProjectsQueryDto } from './dto/list-projects-query.dto';
import { UpdateProjectDto } from './dto/update-project.dto';

@ApiTags('projects')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantGuard)
@Controller('projects')
export class ProjectsController {
  constructor(
    private readonly createProject: CreateProjectUseCase,
    private readonly getProject: GetProjectUseCase,
    private readonly listProjects: ListProjectsUseCase,
    private readonly updateProject: UpdateProjectUseCase,
    private readonly deleteProject: DeleteProjectUseCase,
  ) {}

  @Post()
  create(@Body() dto: CreateProjectDto, @CurrentUser() user: AuthenticatedUser) {
    return this.createProject.execute({
      tenantId: user.tenantId,
      actorId: user.id,
      name: dto.name,
      slug: dto.slug,
      description: dto.description,
    });
  }

  @Get()
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListProjectsQueryDto,
  ) {
    return this.listProjects.execute({
      tenantId: user.tenantId,
      limit: query.limit ?? 20,
      cursor: query.cursor ?? null,
    });
  }

  @Get(':id')
  get(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.getProject.execute({ tenantId: user.tenantId, id });
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProjectDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.updateProject.execute({
      tenantId: user.tenantId,
      actorId: user.id,
      id,
      ...dto,
    });
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.deleteProject.execute({ tenantId: user.tenantId, actorId: user.id, id });
  }
}
