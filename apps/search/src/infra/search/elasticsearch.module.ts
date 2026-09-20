import { Module, Inject, Injectable, type OnModuleInit } from '@nestjs/common';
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
  constructor(
    @Inject(ELASTICSEARCH_CLIENT) private readonly client: Client,
    private readonly config: ConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    await ensureSearchIndex(
      this.client,
      this.config.get<string>('ELASTICSEARCH_INDEX', SEARCH_INDEX),
    );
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