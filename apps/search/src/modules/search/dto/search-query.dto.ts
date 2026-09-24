import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { MAX_SEARCH_FROM } from '../../../core/application/use-cases/search.use-case';

export class SearchQueryDto {
  @ApiProperty({
    description: 'Texte recherché (au moins 2 caractères)',
    minLength: 2,
    maxLength: 100,
  })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  q: string;

  @ApiPropertyOptional({
    description: 'Nombre de résultats par page',
    default: 20,
    minimum: 1,
    maximum: 100,
  })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' || typeof value === 'number' ? Number(value) : value,
  )
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;

  @ApiPropertyOptional({
    description:
      'Offset de la pagination curseur (reprenable depuis `nextFrom` de la réponse précédente)',
    default: 0,
    minimum: 0,
    maximum: MAX_SEARCH_FROM,
  })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' || typeof value === 'number' ? Number(value) : value,
  )
  @IsInt()
  @Min(0)
  @Max(MAX_SEARCH_FROM)
  from: number = 0;
}