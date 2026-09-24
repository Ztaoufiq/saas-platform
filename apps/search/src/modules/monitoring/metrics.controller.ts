import {
  Controller,
  Header,
  Get,
  Inject,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  METRICS_COLLECTOR,
  type MetricsCollector,
} from '../../core/application/ports/metrics-collector.port';

@ApiTags('monitoring')
@SkipThrottle()
@Controller()
export class MetricsController {
  constructor(
    @Inject(METRICS_COLLECTOR)
    private readonly metrics: MetricsCollector,
  ) {}

  @Get('metrics')
  @ApiOperation({ summary: 'Prometheus metrics endpoint' })
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  getMetrics(): Promise<string> {
    return this.metrics.getMetricsText();
  }
}