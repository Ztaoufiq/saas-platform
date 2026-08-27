import {
  Body,
  Controller,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { N8nWebhookGuard } from '../../infra/n8n/n8n-webhook.guard';

// Rate limit on the public webhook endpoint (no JWT): 60 requests/minute.
// ttl is in milliseconds (@nestjs/throttler v6). Only active while the global
// throttler is enabled (THROTTLE_ENABLED=true).
const WEBHOOK_THROTTLE = {
  default: { limit: 60, ttl: 60_000 },
} as const;

@ApiTags('n8n')
@Controller('n8n')
export class N8nWebhookController {
  @Post('webhooks/n8n')
  @HttpCode(HttpStatus.OK)
  @Throttle(WEBHOOK_THROTTLE)
  @UseGuards(N8nWebhookGuard)
  @Header('content-type', 'application/json')
  @ApiOperation({ summary: 'Receive webhook callback from n8n' })
  async webhook(@Body() _body: Record<string, unknown>) {
    return { received: true };
  }
}