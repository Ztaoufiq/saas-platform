import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateSubscriptionDto {
  @ApiProperty({ example: 'pro_monthly', description: 'Plan identifier' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  planId: string;

  @ApiPropertyOptional({
    example: 'cus_ABC123',
    description: 'Stripe customer ID',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  stripeCustomerId?: string;
}
