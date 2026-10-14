import { AggregateRoot } from './aggregate-root';
import type { DomainEvent } from './domain-event';

class TestAggregate extends AggregateRoot {
  constructor(private readonly event: DomainEvent) {
    super();
  }

  emit(): void {
    this.record(this.event);
  }
}

const testEvent: DomainEvent = {
  type: 'user.registered',
  tenantId: 'tenant-a',
  occurredAt: new Date().toISOString(),
  payload: {},
};

describe('AggregateRoot', () => {
  it('returns no event when none was recorded', () => {
    const aggregate = new TestAggregate(testEvent);

    expect(aggregate.pullDomainEvents()).toEqual([]);
  });

  it('returns recorded events once and then empties the buffer', () => {
    const aggregate = new TestAggregate(testEvent);

    aggregate.emit();

    expect(aggregate.pullDomainEvents()).toEqual([testEvent]);
    expect(aggregate.pullDomainEvents()).toEqual([]);
  });

  it('keeps the event buffers isolated between instances', () => {
    const aggregateA = new TestAggregate(testEvent);
    const aggregateB = new TestAggregate(testEvent);

    aggregateA.emit();

    expect(aggregateB.pullDomainEvents()).toEqual([]);
    expect(aggregateA.pullDomainEvents()).toEqual([testEvent]);
  });
});
