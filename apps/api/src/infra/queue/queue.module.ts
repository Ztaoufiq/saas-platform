import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { QUEUES } from '@saas/shared';
import { AuditProcessor } from './audit.processor';

@Module({
  imports: [
    BullModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get<string>('redis.host', 'localhost'),
          port: config.get<number>('redis.port', 6379),
        },
      }),
    }),
    BullModule.registerQueue({ name: QUEUES.AUDIT }),
    BullModule.registerQueue({ name: QUEUES.EMAIL }),
  ],
  providers: [AuditProcessor],
  exports: [BullModule],
})
export class QueueModule {}
