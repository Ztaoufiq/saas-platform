import {
  Body,
  Controller,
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
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/guards/roles.decorator';
import { TenantGuard } from '../../common/tenancy/tenant.guard';
import { CreateWorkflowUseCase } from '../../core/application/use-cases/create-workflow.use-case';
import { ListWorkflowsUseCase } from '../../core/application/use-cases/list-workflows.use-case';
import { ToggleWorkflowStatusUseCase } from '../../core/application/use-cases/toggle-workflow-status.use-case';
import { TriggerWorkflowUseCase } from '../../core/application/use-cases/trigger-workflow.use-case';
import { CurrentUser } from '../../infra/auth/current-user.decorator';
import type { AuthenticatedUser } from '../../infra/auth/current-user.decorator';
import { JwtAuthGuard } from '../../infra/auth/jwt-auth.guard';
import { CreateWorkflowDto } from './dto/create-workflow.dto';
import { ListWorkflowsQueryDto } from './dto/list-workflows-query.dto';
import { TriggerWorkflowDto } from './dto/trigger-workflow.dto';
import { WorkflowPageDto } from './dto/workflow-page.dto';
import {
  N8nWorkflowResultDto,
  WorkflowResponseDto,
} from './dto/workflow-response.dto';
import {
  toN8nWorkflowResultDto,
  toWorkflowResponseDto,
} from './dto/workflow-response.mapper';

@ApiTags('n8n')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantGuard)
@Controller('n8n')
export class N8nController {
  constructor(
    private readonly createWorkflow: CreateWorkflowUseCase,
    private readonly listWorkflows: ListWorkflowsUseCase,
    private readonly triggerWorkflow: TriggerWorkflowUseCase,
    private readonly toggleWorkflowStatus: ToggleWorkflowStatusUseCase,
  ) {}

  @Post('workflows')
  @UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
  @Roles('owner', 'admin')
  @ApiOperation({ summary: 'Create an n8n workflow configuration' })
  @ApiResponse({ status: 201, type: WorkflowResponseDto })
  async create(
    @Body() dto: CreateWorkflowDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<WorkflowResponseDto> {
    const workflow = await this.createWorkflow.execute({
      tenantId: user.tenantId,
      actorId: user.id,
      name: dto.name,
      n8nWorkflowId: dto.n8nWorkflowId,
      webhookUrl: dto.webhookUrl,
      eventType: dto.eventType,
    });
    return toWorkflowResponseDto(workflow);
  }

  @Get('workflows')
  @UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
  @Roles('owner', 'admin')
  @ApiOperation({ summary: 'List n8n workflows for the current tenant' })
  @ApiResponse({ status: 200, type: WorkflowPageDto })
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListWorkflowsQueryDto,
  ) {
    const page = await this.listWorkflows.execute({
      tenantId: user.tenantId,
      limit: query.limit ?? 20,
      cursor: query.cursor ?? null,
    });
    return {
      items: page.items.map((workflow) => toWorkflowResponseDto(workflow)),
      nextCursor: page.nextCursor,
    };
  }

  @Post('workflows/:id/trigger')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
  @Roles('owner', 'admin')
  @ApiOperation({ summary: 'Manually trigger an n8n workflow' })
  @ApiResponse({ status: 200, type: N8nWorkflowResultDto })
  async trigger(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TriggerWorkflowDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<N8nWorkflowResultDto> {
    const result = await this.triggerWorkflow.execute({
      tenantId: user.tenantId,
      workflowId: id,
      payload: dto.payload ?? {},
    });
    return toN8nWorkflowResultDto(result);
  }

  @Patch('workflows/:id/toggle')
  @UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
  @Roles('owner', 'admin')
  @ApiOperation({ summary: 'Toggle n8n workflow active status' })
  @ApiResponse({ status: 200, type: WorkflowResponseDto })
  async toggle(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<WorkflowResponseDto> {
    const workflow = await this.toggleWorkflowStatus.execute({
      tenantId: user.tenantId,
      actorId: user.id,
      workflowId: id,
    });
    return toWorkflowResponseDto(workflow);
  }
}