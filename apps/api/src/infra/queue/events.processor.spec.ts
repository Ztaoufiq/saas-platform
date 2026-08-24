import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import type { DomainEvent } from '../../core/application/ports/domain-event-publisher';
import { EventsProcessor } from './events.processor';

describe('EventsProcessor', () => {
  const processor = new EventsProcessor();

  const event: DomainEvent = {
    type: 'user.registered',
    tenantId: 'tenant-1',
    occurredAt: '2026-08-24T10:00:00.000Z',
    payload: { userId: 'user-1', email: 'john@acme.test', role: 'owner' },
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('journalise le type, le tenant et la date de l’événement reçu', async () => {
    const loggerSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
    const job = { data: event } as Job<DomainEvent>;

    await processor.process(job);

    expect(loggerSpy).toHaveBeenCalledWith(
      '[event] type=user.registered tenant=tenant-1 occurredAt=2026-08-24T10:00:00.000Z',
    );
    loggerSpy.mockRestore();
  });

  it('ne journalise jamais le payload brut de l’événement', async () => {
    let loggedMessage = '';
    const loggerSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation((message: unknown) => {
        loggedMessage = String(message);
      });
    const data: DomainEvent = {
      ...event,
      payload: { userId: 'user-1', passwordHash: 'secret-hash' },
    };
    const job = { data } as Job<DomainEvent>;

    await processor.process(job);

    expect(loggedMessage).not.toContain('passwordHash');
    expect(loggedMessage).not.toContain('secret-hash');
    loggerSpy.mockRestore();
  });
});
