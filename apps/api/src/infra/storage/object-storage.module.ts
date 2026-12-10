import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { OBJECT_STORAGE } from '../../core/application/ports/object-storage';
import { AwsModule } from '../aws/aws.module';
import { S3ObjectStorage } from './s3-object-storage';

@Module({
  imports: [ConfigModule, AwsModule],
  providers: [
    {
      provide: OBJECT_STORAGE,
      useClass: S3ObjectStorage,
    },
  ],
  exports: [OBJECT_STORAGE],
})
export class ObjectStorageModule {}
