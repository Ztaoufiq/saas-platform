import { ApiProperty } from '@nestjs/swagger';
import { InvoiceStatus, type InvoiceContract } from '@saas/shared';

export class InvoiceResponseDto implements InvoiceContract {
  @ApiProperty()
  id: string;

  @ApiProperty()
  tenantId: string;

  @ApiProperty({ nullable: true, type: String })
  stripeInvoiceId: string | null;

  @ApiProperty()
  amountCents: number;

  @ApiProperty()
  currency: string;

  @ApiProperty({ enum: InvoiceStatus })
  status: InvoiceStatus;

  @ApiProperty({ nullable: true, type: String })
  description: string | null;

  @ApiProperty({ nullable: true, type: String })
  customerEmail: string | null;

  @ApiProperty({ nullable: true, type: String })
  paidAt: string | null;

  @ApiProperty()
  createdAt: string;

  @ApiProperty()
  updatedAt: string;
}
