import { plainToInstance, Transform } from 'class-transformer';
import { IsNumber, IsOptional, IsString, Min, validateSync } from 'class-validator';

/**
 * Validated environment for the search service (worker first, HTTP later).
 *
 * The search worker is a READ-ONLY consumer: it reads source rows from the
 * PostgreSQL `search_reader` role and the Mongo dedup collection, and writes
 * exclusively to Elasticsearch. This validation is only about shape; the
 * read-only guarantee is enforced by the database role, never by this code.
 */
export class SearchEnvironmentVariables {
  @IsString()
  NODE_ENV: string = 'development';

  @IsNumber()
  @Transform(({ value }) => Number(value))
  PORT: number = 3002;

  @IsString()
  REDIS_HOST: string = 'localhost';

  @IsNumber()
  @Transform(({ value }) => Number(value))
  REDIS_PORT: number = 6379;

  @IsString()
  MONGO_URI: string = 'mongodb://localhost:27017/search';

  @IsString()
  ELASTICSEARCH_URL: string = 'http://localhost:9200';

  @IsOptional()
  @IsString()
  ELASTICSEARCH_USER?: string;

  @IsOptional()
  @IsString()
  ELASTICSEARCH_PASS?: string;

  @IsString()
  ELASTICSEARCH_INDEX: string = 'search_documents';

  @IsNumber()
  @Min(100)
  @Transform(({ value }) => Number(value))
  ELASTICSEARCH_REQUEST_TIMEOUT_MS: number = 30_000;

  // Read-only PostgreSQL replica credentials (role `search_reader`): the
  // enricher ONLY reads source rows used to build indexed documents.
  @IsString()
  POSTGRES_RO_HOST: string = 'localhost';

  @IsNumber()
  @Transform(({ value }) => Number(value))
  POSTGRES_RO_PORT: number = 5432;

  @IsString()
  POSTGRES_RO_USER: string = 'search_reader';

  @IsString()
  POSTGRES_RO_PASSWORD: string = 'search_reader';

  @IsString()
  POSTGRES_RO_DB: string = 'saas';

  // Dedup marker TTL (seconds): bounds the crash-window between checkAndMark
  // and the successful Elasticsearch upsert. Default 7 days.
  @IsNumber()
  @Min(60)
  @Transform(({ value }) => Number(value))
  SEARCH_DEDUP_TTL_SECONDS: number = 604_800;

  @IsOptional()
  @IsString()
  LOG_LEVEL?: string;

  @IsOptional()
  @IsString()
  LOG_FORMAT?: string;
}

export function validateSearchConfig(
  config: Record<string, unknown>,
): SearchEnvironmentVariables {
  const validated = plainToInstance(SearchEnvironmentVariables, config, {
    enableImplicitConversion: false,
  });

  const errors = validateSync(validated, {
    skipMissingProperties: false,
    whitelist: true,
  });

  if (errors.length > 0) {
    throw new Error(`Invalid search configuration: ${errors.toString()}`);
  }

  return validated;
}