import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsString,
  Length,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { MAX_OBJECT_SIZE_BYTES } from '../../../core/application/ports/object-storage';

// Base64-encoded SHA-256 digest: exactly 44 chars ending with a single '='.
const SHA256_BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4}){10}[A-Za-z0-9+/]{3}=$/;

export class CreateProjectAttachmentDto {
  @ApiProperty({ example: 'report.pdf', maxLength: 255 })
  @IsString()
  @Length(1, 255)
  fileName: string;

  @ApiProperty({ example: 'application/pdf', maxLength: 255 })
  @IsString()
  @Length(1, 255)
  contentType: string;

  @ApiProperty({
    example: 1234,
    minimum: 1,
    maximum: MAX_OBJECT_SIZE_BYTES,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_OBJECT_SIZE_BYTES)
  contentLength: number;

  @ApiProperty({
    description: 'Base64-encoded SHA-256 digest of the file (44 chars)',
    example: 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=',
  })
  @IsString()
  @Matches(SHA256_BASE64_PATTERN, {
    message: 'checksumSha256 must be a base64-encoded SHA-256 digest',
  })
  checksumSha256: string;
}
