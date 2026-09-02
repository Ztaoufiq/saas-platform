import { Global, Module } from '@nestjs/common';
import { CORRELATION_CONTEXT } from '../../core/application/ports/correlation-context';
import { AsyncLocalStorageCorrelationContext } from './async-local-storage-correlation-context';

@Global()
@Module({
  providers: [
    {
      provide: CORRELATION_CONTEXT,
      useClass: AsyncLocalStorageCorrelationContext,
    },
  ],
  exports: [CORRELATION_CONTEXT],
})
export class CorrelationModule {}