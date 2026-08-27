import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { DOMAIN_EVENT_TYPES } from '../../../core/application/ports/domain-event-publisher';
import { IsSafeWebhookUrl } from './is-safe-webhook-url.validator';

export class CreateWorkflowDto {
  @ApiProperty({ example: 'Audit notifications' })
  @IsNotEmpty()
  @IsString()
  @MaxLength(200)
  name: string;

  @ApiProperty({ example: 'wf_abc123' })
  @IsNotEmpty()
  @IsString()
  @MaxLength(200)
  n8nWorkflowId: string;

  @ApiProperty({ example: 'https://n8n.example.com/webhook/abc123' })
  @IsSafeWebhookUrl()
  webhookUrl: string;

  @ApiProperty({
    example: 'user.registered',
    description: 'Domain event type that triggers this workflow',
  })
  @IsNotEmpty()
  @IsIn(Object.values(DOMAIN_EVENT_TYPES))
  eventType: string;
}