import {
  DEFAULT_OUTBOX_MAX_ATTEMPTS,
  OutboxEntry,
  OutboxStatus,
} from './outbox-entry.entity';

const baseProps = {
  id: 'entry-1',
  tenantId: 'tenant-a',
  type: 'user.registered' as const,
  payload: { userId: 'user-1' },
  occurredAt: new Date('2026-08-26T10:00:00.000Z'),
};

describe('OutboxEntry', () => {
  it('applies defaults on create (PENDING, 0 attempts, no error, version 0)', () => {
    const entry = OutboxEntry.create({ ...baseProps });

    expect(entry.status).toBe(OutboxStatus.Pending);
    expect(entry.attempts).toBe(0);
    expect(entry.lastError).toBeNull();
    expect(entry.processedAt).toBeNull();
    expect(entry.correlationId).toBeNull();
    expect(entry.maxAttempts).toBe(DEFAULT_OUTBOX_MAX_ATTEMPTS);
    expect(entry.version).toBe(0);
    expect(entry.createdAt).toBeInstanceOf(Date);
    expect(entry.updatedAt).toBe(entry.createdAt);
  });

  it('preserves explicit values (rehydration)', () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    const updatedAt = new Date('2026-01-02T00:00:00.000Z');

    const entry = OutboxEntry.create({
      ...baseProps,
      status: OutboxStatus.Failed,
      attempts: 3,
      lastError: 'boom',
      processedAt: null,
      maxAttempts: 10,
      createdAt,
      updatedAt,
      version: 4,
      correlationId: 'corr-1',
    });

    expect(entry.status).toBe(OutboxStatus.Failed);
    expect(entry.attempts).toBe(3);
    expect(entry.lastError).toBe('boom');
    expect(entry.maxAttempts).toBe(10);
    expect(entry.createdAt).toBe(createdAt);
    expect(entry.updatedAt).toBe(updatedAt);
    expect(entry.version).toBe(4);
    expect(entry.correlationId).toBe('corr-1');
  });

  it('markProcessed sets PROCESSED, stamps processedAt and clears lastError', () => {
    const now = new Date('2026-09-01T12:00:00.000Z');
    const entry = OutboxEntry.create({
      ...baseProps,
      status: OutboxStatus.Failed,
      attempts: 2,
      lastError: 'boom',
    });

    entry.markProcessed(now);

    expect(entry.status).toBe(OutboxStatus.Processed);
    expect(entry.processedAt).toBe(now);
    expect(entry.lastError).toBeNull();
    expect(entry.updatedAt).toBe(now);
  });

  it('markProcessed is idempotent on an already PROCESSED entry', () => {
    const processedAt = new Date('2026-09-01T12:00:00.000Z');
    const updatedAt = new Date('2026-09-02T12:00:00.000Z');
    const entry = OutboxEntry.create({
      ...baseProps,
      status: OutboxStatus.Processed,
      processedAt,
      updatedAt,
    });

    entry.markProcessed(new Date('2026-09-03T12:00:00.000Z'));

    expect(entry.status).toBe(OutboxStatus.Processed);
    expect(entry.processedAt).toBe(processedAt);
    expect(entry.updatedAt).toBe(updatedAt);
  });

  it('recordFailure increments attempts and stays PENDING below the threshold', () => {
    const now = new Date('2026-09-01T12:00:00.000Z');
    const entry = OutboxEntry.create({ ...baseProps });

    entry.recordFailure('redis down', 5, now);

    expect(entry.status).toBe(OutboxStatus.Pending);
    expect(entry.attempts).toBe(1);
    expect(entry.lastError).toBe('redis down');
    expect(entry.processedAt).toBeNull();
    expect(entry.updatedAt).toBe(now);
  });

  it('recordFailure dead-letters at the threshold', () => {
    const entry = OutboxEntry.create({
      ...baseProps,
      attempts: 4,
      maxAttempts: 5,
    });

    entry.recordFailure('redis down', 5);

    expect(entry.attempts).toBe(5);
    expect(entry.status).toBe(OutboxStatus.DeadLetter);
  });

  it('uses the default maxAttempts when none is provided', () => {
    const entry = OutboxEntry.create({ ...baseProps });

    entry.recordFailure('x');

    expect(entry.attempts).toBe(1);
    expect(entry.status).toBe(OutboxStatus.Pending);
  });

  it('falls back to a generic reason when none is provided', () => {
    const entry = OutboxEntry.create({ ...baseProps });

    entry.recordFailure(undefined, 5);

    expect(entry.lastError).toBe('delivery failed');
  });

  it('caps the stored lastError at 500 characters', () => {
    const entry = OutboxEntry.create({ ...baseProps });

    entry.recordFailure('x'.repeat(600), 5);

    expect(entry.lastError).toHaveLength(500);
  });

  it('recordFailure is a no-op on an already PROCESSED entry', () => {
    const entry = OutboxEntry.create({
      ...baseProps,
      status: OutboxStatus.Processed,
    });

    entry.recordFailure('late failure', 5);

    expect(entry.status).toBe(OutboxStatus.Processed);
    expect(entry.attempts).toBe(0);
    expect(entry.lastError).toBeNull();
  });

  it('isEligible reflects PENDING and remaining attempts', () => {
    const pending = OutboxEntry.create({ ...baseProps });
    const deadLettered = OutboxEntry.create({
      ...baseProps,
      status: OutboxStatus.DeadLetter,
      attempts: 5,
    });

    expect(pending.isEligible(5)).toBe(true);
    expect(deadLettered.isEligible(5)).toBe(false);
    expect(
      OutboxEntry.create({ ...baseProps, attempts: 5 }).isEligible(5),
    ).toBe(false);
  });

  it('records no domain events even after state transitions', () => {
    const entry = OutboxEntry.create({ ...baseProps });

    entry.recordFailure('boom', 5);
    entry.markProcessed();

    expect(entry.pullDomainEvents()).toEqual([]);
  });
});
