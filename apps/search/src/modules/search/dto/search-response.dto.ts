import { ApiProperty } from '@nestjs/swagger';
import type { SearchResourceType } from '../../../core/domain/search-document.entity';

export class SearchHitResponseDto {
  @ApiProperty({ enum: ['user', 'project', 'invoice', 'subscription'] })
  resourceType: SearchResourceType;

  @ApiProperty()
  resourceId: string;

  @ApiProperty({ type: 'object', additionalProperties: true })
  fields: Record<string, unknown>;
}

export class SearchResponseDto {
  @ApiProperty({ type: [SearchHitResponseDto] })
  items: SearchHitResponseDto[];

  @ApiProperty()
  total: number;

  @ApiProperty({
    description:
      'Offset à passer au prochain appel pour la page suivante, ou null si la fin est atteinte',
    nullable: true,
  })
  nextFrom: number | null;
}

export class ReconcileResponseDto {
  @ApiProperty({ description: 'Documents de la source parcourus' })
  scanned: number;

  @ApiProperty({ description: 'Documents (ré)indexés car absents ou obsolètes' })
  repaired: number;
}