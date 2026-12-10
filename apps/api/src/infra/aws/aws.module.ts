import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { createS3Client, createSesV2Client } from './aws-client.factory';
import { AWS_S3_CLIENT, AWS_SES_CLIENT } from './aws.tokens';

/**
 * NestJS infrastructure module wiring AWS SDK v3 clients.
 *
 * Provides S3 and SESv2 clients configured from the `aws.*` config namespace.
 * No business logic, no core/ dependency. Not global: import explicitly in the
 * modules that need AWS I/O (future AWS-3/AWS-5 adapters). Registered in the
 * API composition root (AppModule) so the wiring stays validated at bootstrap.
 */
@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: AWS_S3_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => createS3Client(config),
    },
    {
      provide: AWS_SES_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => createSesV2Client(config),
    },
  ],
  exports: [AWS_S3_CLIENT, AWS_SES_CLIENT],
})
export class AwsModule {}
