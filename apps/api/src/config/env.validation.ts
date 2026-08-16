import { plainToInstance, Transform } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MinLength,
  validateSync,
} from 'class-validator';

export enum Environment {
  Development = 'development',
  Production = 'production',
  Test = 'test',
  Staging = 'staging',
}

export class EnvironmentVariables {
  @IsEnum(Environment)
  NODE_ENV: Environment = Environment.Development;

  @IsNumber()
  @Transform(({ value }) => Number(value))
  PORT: number = 3001;

  @IsString()
  API_PREFIX: string = 'api';

  @IsString()
  API_VERSION: string = 'v1';

  @IsString()
  POSTGRES_HOST: string = 'localhost';

  @IsNumber()
  @Transform(({ value }) => Number(value))
  POSTGRES_PORT: number = 5432;

  @IsString()
  POSTGRES_USER: string = 'saas';

  @IsString()
  POSTGRES_PASSWORD: string = 'saas';

  @IsString()
  POSTGRES_DB: string = 'saas';

  @IsString()
  MONGO_URI: string = 'mongodb://localhost:27017/saas';

  @IsString()
  REDIS_HOST: string = 'localhost';

  @IsNumber()
  @Transform(({ value }) => Number(value))
  REDIS_PORT: number = 6379;

  @IsNotEmpty()
  @IsString()
  @MinLength(16)
  JWT_SECRET: string;

  @IsString()
  JWT_EXPIRES_IN: string = '15m';

  @IsString()
  REFRESH_TOKEN_EXPIRES_IN: string = '7d';

  @IsOptional()
  @IsString()
  OAUTH_CLIENT_ID?: string;

  @IsOptional()
  @IsString()
  OAUTH_CLIENT_SECRET?: string;

  @IsOptional()
  @IsString()
  OAUTH_AUTHORIZATION_URL?: string;

  @IsOptional()
  @IsString()
  OAUTH_TOKEN_URL?: string;

  @IsOptional()
  @IsString()
  OAUTH_USERINFO_URL?: string;

  @IsOptional()
  @IsString()
  OAUTH_REDIRECT_URI?: string;

  // Web application URL: must be validated so it reaches process.env
  // (used by oauth.webAppUrl and the CORS bootstrap).
  @IsOptional()
  @IsString()
  WEB_APP_URL?: string;

  @IsOptional()
  @IsString()
  CORS_ORIGINS?: string;
}

export function validateConfig(config: Record<string, unknown>): EnvironmentVariables {
  const validated = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: false,
  });

  const errors = validateSync(validated, {
    skipMissingProperties: false,
    whitelist: true,
  });

  if (errors.length > 0) {
    throw new Error(`Configuration invalide : ${errors.toString()}`);
  }

  return validated;
}
