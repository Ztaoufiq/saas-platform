import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';

export class ListProjectAttachmentsQueryDto {
  @ApiPropertyOptional({ example: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @ApiPropertyOptional({
    description: 'Opaque cursor for pagination',
    pattern: '^[A-Za-z0-9_-]+=*$',
  })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]+=*$/, { message: 'invalid cursor' })
  cursor?: string;
}
