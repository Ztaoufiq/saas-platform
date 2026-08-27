import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class WorkflowResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  tenantId: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  n8nWorkflowId: string;

  @ApiProperty()
  webhookUrl: string;

  @ApiProperty()
  eventType: string;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class N8nWorkflowResultDto {
  @ApiProperty()
  success: boolean;

  @ApiPropertyOptional()
  executionId?: string;

  @ApiPropertyOptional()
  error?: string;
}
