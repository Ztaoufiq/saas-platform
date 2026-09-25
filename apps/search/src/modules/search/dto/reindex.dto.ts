import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class ReindexDto {
  @ApiPropertyOptional({
    description:
      'Taille de page de la réconciliation (le use case parcourt toutes les pages du tenant)',
    default: 50,
    minimum: 1,
    maximum: 500,
  })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' || typeof value === 'number' ? Number(value) : value,
  )
  @IsInt()
  @Min(1)
  @Max(500)
  limit: number = 50;
}