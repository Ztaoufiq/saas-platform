import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { TenantGuard } from '../../common/tenancy/tenant.guard';
import { CreateInvoiceUseCase } from '../../core/application/use-cases/create-invoice.use-case';
import { CreateSubscriptionUseCase } from '../../core/application/use-cases/create-subscription.use-case';
import { GetInvoiceUseCase } from '../../core/application/use-cases/get-invoice.use-case';
import { HandleStripeWebhookUseCase } from '../../core/application/use-cases/handle-stripe-webhook.use-case';
import { ListInvoicesUseCase } from '../../core/application/use-cases/list-invoices.use-case';
import { CurrentUser } from '../../infra/auth/current-user.decorator';
import type { AuthenticatedUser } from '../../infra/auth/current-user.decorator';
import { JwtAuthGuard } from '../../infra/auth/jwt-auth.guard';
import { StripeWebhookGuard } from '../../infra/payment/stripe-webhook.guard';
import { CreateInvoiceDto } from './dto/create-invoice.dto';
import { CreateSubscriptionDto } from './dto/create-subscription.dto';
import { ListInvoicesQueryDto } from './dto/list-invoices-query.dto';

@ApiTags('billing')
@Controller('billing')
export class BillingController {
  constructor(
    private readonly createInvoice: CreateInvoiceUseCase,
    private readonly listInvoices: ListInvoicesUseCase,
    private readonly getInvoice: GetInvoiceUseCase,
    private readonly handleStripeWebhook: HandleStripeWebhookUseCase,
    private readonly createSubscriptionUseCase: CreateSubscriptionUseCase,
  ) {}

  @Post('invoices')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, TenantGuard)
  create(@Body() dto: CreateInvoiceDto, @CurrentUser() user: AuthenticatedUser) {
    return this.createInvoice.execute({
      tenantId: user.tenantId,
      actorId: user.id,
      amountCents: dto.amountCents,
      currency: dto.currency,
      description: dto.description,
      customerEmail: dto.customerEmail,
    });
  }

  @Post('subscriptions')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, TenantGuard)
  createSubscription(
    @Body() dto: CreateSubscriptionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.createSubscriptionUseCase.execute({
      tenantId: user.tenantId,
      actorId: user.id,
      stripeCustomerId: dto.stripeCustomerId,
      planId: dto.planId,
    });
  }

  @Get('invoices')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, TenantGuard)
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListInvoicesQueryDto,
  ) {
    return this.listInvoices.execute({
      tenantId: user.tenantId,
      limit: query.limit ?? 20,
      cursor: query.cursor ?? null,
    });
  }

  @Get('invoices/:id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, TenantGuard)
  get(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.getInvoice.execute({ tenantId: user.tenantId, id });
  }

  @Post('webhooks/stripe')
  @SkipThrottle()
  @UseGuards(StripeWebhookGuard)
  @Header('content-type', 'application/json')
  async webhook(@Req() req: Record<string, unknown>) {
    const headers = req.headers as Record<string, unknown>;
    const signature = (headers['stripe-signature'] as string) ?? '';
    const payload = (req.rawBody as string | Buffer) ?? (req.body as string | Buffer);
    return this.handleStripeWebhook.execute({ payload, signature });
  }
}
