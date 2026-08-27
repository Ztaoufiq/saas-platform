import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  N8nGateway,
  N8nWorkflowResult,
  TriggerN8nWorkflowParams,
} from '../../core/application/ports/n8n-gateway';

export const N8N_HTTP_CLIENT = 'N8N_HTTP_CLIENT';

export interface HttpClient {
  post(
    url: string,
    data: unknown,
    config?: unknown,
  ): Promise<{ data: unknown; status: number }>;
}

@Injectable()
export class HttpN8nGateway implements N8nGateway {
  private readonly logger = new Logger(HttpN8nGateway.name);

  constructor(
    @Inject(N8N_HTTP_CLIENT)
    private readonly httpClient: HttpClient,
    private readonly config: ConfigService,
  ) {}

  async triggerWorkflow(
    params: TriggerN8nWorkflowParams,
  ): Promise<N8nWorkflowResult> {
    const webhookSecret = this.config.get<string>('n8n.webhookSecret', '');

    try {
      this.logger.log({
        message: 'Triggering n8n workflow',
        tenantId: params.tenantId,
        eventType: params.eventType,
        webhookUrl: params.webhookUrl,
      });

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Tenant-Id': params.tenantId,
        'X-Event-Type': params.eventType,
      };
      if (webhookSecret) {
        headers['X-Webhook-Secret'] = webhookSecret;
      }

      const response = await this.httpClient.post(
        params.webhookUrl,
        {
          tenantId: params.tenantId,
          eventType: params.eventType,
          payload: params.payload,
          timestamp: new Date().toISOString(),
        },
        { headers },
      );

      return {
        success: response.status >= 200 && response.status < 300,
        executionId: (response.data as Record<string, unknown>)
          ?.executionId as string | undefined,
      };
    } catch (error) {
      this.logger.error({
        message: 'Failed to trigger n8n workflow',
        tenantId: params.tenantId,
        eventType: params.eventType,
        err: error as Error,
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }
}
