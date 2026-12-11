import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/guards/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantGuard } from '../../common/tenancy/tenant.guard';
import { ConfirmProjectAttachmentUploadUseCase } from '../../core/application/use-cases/confirm-project-attachment-upload.use-case';
import { CreateProjectAttachmentUseCase } from '../../core/application/use-cases/create-project-attachment.use-case';
import { DeleteProjectAttachmentUseCase } from '../../core/application/use-cases/delete-project-attachment.use-case';
import { ListProjectAttachmentsUseCase } from '../../core/application/use-cases/list-project-attachments.use-case';
import { CurrentUser } from '../../infra/auth/current-user.decorator';
import type { AuthenticatedUser } from '../../infra/auth/current-user.decorator';
import { JwtAuthGuard } from '../../infra/auth/jwt-auth.guard';
import { CreateProjectAttachmentDto } from './dto/create-project-attachment.dto';
import { ListProjectAttachmentsQueryDto } from './dto/list-project-attachments-query.dto';
import {
  toPresignedUploadResponseDto,
  toProjectAttachmentResponseDto,
} from './dto/project-attachment-response.mapper';

@ApiTags('project-attachments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard)
@Controller('projects/:projectId/attachments')
export class ProjectAttachmentsController {
  constructor(
    private readonly createAttachment: CreateProjectAttachmentUseCase,
    private readonly listAttachments: ListProjectAttachmentsUseCase,
    private readonly confirmUpload: ConfirmProjectAttachmentUploadUseCase,
    private readonly deleteAttachment: DeleteProjectAttachmentUseCase,
  ) {}

  @Post()
  @Roles('owner', 'admin', 'member')
  @ApiOperation({ summary: 'Create a PENDING attachment and presigned upload' })
  @ApiResponse({ status: 201 })
  async create(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: CreateProjectAttachmentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const result = await this.createAttachment.execute({
      tenantId: user.tenantId,
      projectId,
      fileName: dto.fileName,
      contentType: dto.contentType,
      contentLength: dto.contentLength,
      checksumSha256: dto.checksumSha256,
    });
    return {
      attachment: toProjectAttachmentResponseDto(result.attachment),
      upload: toPresignedUploadResponseDto(result.upload),
    };
  }

  @Get()
  @Roles('owner', 'admin', 'member')
  @ApiOperation({ summary: 'List project attachments (tenant-scoped)' })
  async list(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Query() query: ListProjectAttachmentsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const page = await this.listAttachments.execute({
      tenantId: user.tenantId,
      projectId,
      limit: query.limit ?? 20,
      cursor: query.cursor ?? null,
    });
    return {
      items: page.items.map((attachment) =>
        toProjectAttachmentResponseDto(attachment),
      ),
      nextCursor: page.nextCursor,
    };
  }

  @Post(':attachmentId/confirm')
  @HttpCode(HttpStatus.OK)
  @Roles('owner', 'admin', 'member')
  @ApiOperation({ summary: 'Confirm the upload and activate the attachment' })
  async confirm(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const attachment = await this.confirmUpload.execute({
      tenantId: user.tenantId,
      projectId,
      attachmentId,
    });
    return toProjectAttachmentResponseDto(attachment);
  }

  @Delete(':attachmentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles('owner', 'admin')
  @ApiOperation({ summary: 'Delete a project attachment (S3 then database)' })
  async remove(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.deleteAttachment.execute({
      tenantId: user.tenantId,
      projectId,
      id: attachmentId,
    });
  }
}
