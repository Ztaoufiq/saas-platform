import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsObject, IsOptional } from 'class-validator';

export class TriggerWorkflowDto {
  @ApiPropertyOptional({
    example: { userId: '123', email: 'test@test.com' },
  })
  @IsOptional()
  @IsObject()
  payload?: Record<string, unknown>;
}
