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
import { toProjectResponseDto } from './dto/project-response.mapper';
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
  async create(
    @Body() dto: CreateProjectDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const project = await this.createProject.execute({
      tenantId: user.tenantId,
      actorId: user.id,
      name: dto.name,
      slug: dto.slug,
      description: dto.description,
    });
    return toProjectResponseDto(project);
  }

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListProjectsQueryDto,
  ) {
    const page = await this.listProjects.execute({
      tenantId: user.tenantId,
      limit: query.limit ?? 20,
      cursor: query.cursor ?? null,
    });
    return {
      items: page.items.map((item) => toProjectResponseDto(item)),
      nextCursor: page.nextCursor,
    };
  }

  @Get(':id')
  async get(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const project = await this.getProject.execute({
      tenantId: user.tenantId,
      id,
    });
    return toProjectResponseDto(project);
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProjectDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const project = await this.updateProject.execute({
      tenantId: user.tenantId,
      actorId: user.id,
      id,
      ...dto,
    });
    return toProjectResponseDto(project);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.deleteProject.execute({
      tenantId: user.tenantId,
      actorId: user.id,
      id,
    });
  }
}
