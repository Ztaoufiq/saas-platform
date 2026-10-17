import { ApiProperty } from '@nestjs/swagger';
import { SubscriptionStatus, type SubscriptionContract } from '@saas/shared';

export class SubscriptionResponseDto implements SubscriptionContract {
  @ApiProperty()
  id: string;

  @ApiProperty()
  tenantId: string;

  @ApiProperty({ nullable: true, type: String })
  stripeSubscriptionId: string | null;

  @ApiProperty({ nullable: true, type: String })
  stripeCustomerId: string | null;

  @ApiProperty()
  planId: string;

  @ApiProperty({ enum: SubscriptionStatus })
  status: SubscriptionStatus;

  @ApiProperty({ nullable: true, type: String })
  currentPeriodStart: string | null;

  @ApiProperty({ nullable: true, type: String })
  currentPeriodEnd: string | null;

  @ApiProperty()
  createdAt: string;

  @ApiProperty()
  updatedAt: string;
}
