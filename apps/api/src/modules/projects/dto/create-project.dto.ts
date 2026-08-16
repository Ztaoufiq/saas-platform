import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';

export class CreateProjectDto {
  @ApiProperty({ example: 'Website redesign' })
  @IsString()
  @Length(2, 120)
  name: string;

  @ApiProperty({ example: 'website-redesign' })
  @IsString()
  @Length(2, 80)
  @Matches(/^[a-z0-9-]+$/, {
    message: 'Le slug ne peut contenir que des minuscules, chiffres et tirets',
  })
  slug: string;

  @ApiPropertyOptional({
    example: 'Refonte du site vitrine',
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;
}
