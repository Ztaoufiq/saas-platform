import { Global, Module } from '@nestjs/common';
import {
  METRICS_COLLECTOR,
} from '../../core/application/ports/metrics-collector.port';
import { PromClientMetricsCollector } from '../../infra/metrics/prom-client-metrics.collector';
import { MetricsController } from './metrics.controller';

@Global()
@Module({
  controllers: [MetricsController],
  providers: [
    {
      provide: METRICS_COLLECTOR,
      useClass: PromClientMetricsCollector,
    },
  ],
  exports: [METRICS_COLLECTOR],
})
export class MetricsModule {}
