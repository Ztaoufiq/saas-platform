import { Module, Inject, Injectable, type OnModuleInit, Logger } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import type { Client } from '@elastic/elasticsearch';
import {
  SEARCH_INDEX_REPOSITORY,
} from '../../core/application/ports/search-index.repository';
import {
  SEARCH_QUERY_REPOSITORY,
} from '../../core/application/ports/search-query.repository';
import {
  createElasticsearchClient,
  resolveElasticsearchConfig,
} from './elasticsearch-config';
import { ELASTICSEARCH_CLIENT, SEARCH_INDEX } from './elasticsearch.constants';
import { ElasticSearchIndexRepository } from './elasticsearch-index.repository';
import { ensureSearchIndex } from './elasticsearch.mappings';
import { ElasticSearchQueryRepository } from './elasticsearch-query.repository';

@Injectable()
export class ElasticsearchLifecycle implements OnModuleInit {
  private readonly logger = new Logger(ElasticsearchLifecycle.name);

  constructor(
    @Inject(ELASTICSEARCH_CLIENT) private readonly client: Client,
    private readonly config: ConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    const index = this.config.get<string>('ELASTICSEARCH_INDEX', SEARCH_INDEX);
    const shards = this.config.get<number>('ELASTICSEARCH_INDEX_SHARDS', 1) ?? 1;
    const replicas = this.config.get<number>('ELASTICSEARCH_INDEX_REPLICAS', 1) ?? 1;
    const refreshInterval =
      this.config.get<string>('ELASTICSEARCH_INDEX_REFRESH_INTERVAL', '1s') ?? '1s';

    await ensureSearchIndex(
      this.client,
      index,
      {
        numberOfShards: shards,
        numberOfReplicas: replicas,
        refreshInterval,
      },
      {
        onTemplateError: (error) =>
          this.logger.warn(
            `index template upsert failed for "${index}"; continuing with best-effort index creation: ${
              error instanceof Error ? error.message : String(error)
            }`,
          ),
      },
    );

    const ismEnabled =
      (this.config.get<boolean>('ELASTICSEARCH_ISM_ENABLED', false) as boolean | undefined) === true;
    if (ismEnabled) {
      const retentionDays =
        this.config.get<number>('ELASTICSEARCH_ISM_RETENTION_DAYS', 365) ?? 365;
      try {
        await this.applyIsmPolicy(index, retentionDays);
      } catch (error) {
        this.logger.warn(
          `ISM policy application skipped (plugin may be unavailable): ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
  }

  private async applyIsmPolicy(index: string, retentionDays: number): Promise<void> {
    const policyId = `${index}_lifecycle`;
    const policy = {
      policy: {
        description: 'Delete search documents after retention period',
        default_state: 'hot',
        states: [
          {
            name: 'hot',
            actions: [],
            transitions: [
              {
                state_name: 'delete',
                conditions: { min_index_age: `${retentionDays}d` },
              },
            ],
          },
          {
            name: 'delete',
            actions: [{ delete: {} }],
            transitions: [],
          },
        ],
        ism_template: [{ index_patterns: [index + '*'], priority: 100 }],
      },
    };

    await (this.client as unknown as {
      transport: { request: (opts: unknown) => Promise<unknown> };
    }).transport.request({
      method: 'PUT',
      path: `/_plugins/_ism/policies/${policyId}`,
      body: policy,
    });

    try {
      await (this.client as unknown as {
        transport: { request: (opts: unknown) => Promise<unknown> };
      }).transport.request({
        method: 'POST',
        path: `/_plugins/_ism/add/${index}`,
        body: { policy_id: policyId },
      });
    } catch (error) {
      // Already attached or not applicable: keep boot resilient, but trace it.
      this.logger.debug(
        `ISM policy attach skipped for "${index}": ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}

@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: ELASTICSEARCH_CLIENT,
      useFactory: (config: ConfigService) =>
        createElasticsearchClient(resolveElasticsearchConfig(config)),
      inject: [ConfigService],
    },
    {
      provide: SEARCH_INDEX_REPOSITORY,
      useFactory: (client: Client, config: ConfigService) =>
        new ElasticSearchIndexRepository(
          client,
          config.get<string>('ELASTICSEARCH_INDEX', SEARCH_INDEX),
        ),
      inject: [ELASTICSEARCH_CLIENT, ConfigService],
    },
    {
      provide: SEARCH_QUERY_REPOSITORY,
      useFactory: (client: Client, config: ConfigService) =>
        new ElasticSearchQueryRepository(
          client,
          config.get<string>('ELASTICSEARCH_INDEX', SEARCH_INDEX),
        ),
      inject: [ELASTICSEARCH_CLIENT, ConfigService],
    },
    ElasticsearchLifecycle,
  ],
  exports: [ELASTICSEARCH_CLIENT, SEARCH_INDEX_REPOSITORY, SEARCH_QUERY_REPOSITORY],
})
export class ElasticsearchModule {}