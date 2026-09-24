import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsString } from 'class-validator';
import {
  SEARCH_RESOURCE_TYPES,
  type SearchResourceType,
} from '../../../core/domain/search-document.entity';

export class DeleteResourceDto {
  @ApiProperty({
    description: 'Type de ressource à retirer de l’index',
    enum: SEARCH_RESOURCE_TYPES,
  })
  @IsEnum(SEARCH_RESOURCE_TYPES)
  resourceType: SearchResourceType;

  @ApiProperty({ description: 'Identifiant de la ressource' })
  @IsString()
  @IsNotEmpty()
  resourceId: string;
}