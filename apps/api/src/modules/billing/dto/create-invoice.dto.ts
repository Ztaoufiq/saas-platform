import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsInt,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateInvoiceDto {
  @ApiProperty({ example: 2999, description: 'Amount in cents' })
  @IsInt()
  @Min(1)
  amountCents: number;

  @ApiPropertyOptional({ example: 'usd' })
  @IsOptional()
  @IsString()
  @Length(3, 3)
  currency?: string;

  @ApiPropertyOptional({ example: 'Pro plan - January 2026' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({ example: 'customer@acme.test' })
  @IsOptional()
  @IsEmail()
  customerEmail?: string;
}
