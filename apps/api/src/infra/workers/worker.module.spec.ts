import 'reflect-metadata';
import { AuditProcessor } from '../queue/audit.processor';
import { EmailProcessor } from '../queue/email.processor';
import { DisabledConsumerWorker } from '../queue/disabled-consumer-worker';
import { EventsProcessor } from '../queue/events.processor';
import { OutboxRelayProcessor } from '../outbox/outbox-relay.processor';
import { WorkerLifecycleLogger } from './worker-lifecycle.logger';
import {
  WorkerModule,
} from './worker.module';

describe('WorkerModule', () => {
  it('registers the audit and email processors', () => {
    const providers: unknown[] =
      Reflect.getMetadata('providers', WorkerModule) ?? [];

    expect(providers).toContain(AuditProcessor);
    expect(providers).toContain(EmailProcessor);
  });

  it('does not register the disabled consumer worker placeholder', () => {
    const providers: unknown[] =
      Reflect.getMetadata('providers', WorkerModule) ?? [];

    expect(providers).not.toContain(DisabledConsumerWorker);
  });

  it('registers the lifecycle logger', () => {
    const providers: unknown[] =
      Reflect.getMetadata('providers', WorkerModule) ?? [];

    expect(providers).toContain(WorkerLifecycleLogger);
  });

  it('never registers event/n8n/outbox processors (consumer-only module)', () => {
    const providers: unknown[] =
      Reflect.getMetadata('providers', WorkerModule) ?? [];

    expect(providers).not.toContain(EventsProcessor);
    expect(providers).not.toContain(OutboxRelayProcessor);
  });
});
