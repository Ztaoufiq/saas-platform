import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { WorkflowResponseDto } from './workflow-response.dto';

export class WorkflowPageDto {
  @ApiProperty({ type: [WorkflowResponseDto] })
  items: WorkflowResponseDto[];

  @ApiPropertyOptional({ nullable: true })
  nextCursor: string | null;
}