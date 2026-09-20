import { searchEventId } from './search-event-id';
import type { SearchIndexedEvent } from './search-indexed-event';

const baseEvent: SearchIndexedEvent = {
  type: 'project.created',
  tenantId: 'tenant-1',
  occurredAt: '2026-09-20T10:00:00.000Z',
  payload: { projectId: 'project-42', name: 'Acme' },
};

describe('searchEventId', () => {
  it('is stable for the same logical event (redelivery dedup)', () => {
    expect(searchEventId(baseEvent)).toBe(searchEventId({ ...baseEvent }));
  });

  it('changes when the payload changes', () => {
    const other = {
      ...baseEvent,
      payload: { projectId: 'project-42', name: 'Acme updated' },
    };
    expect(searchEventId(other)).not.toBe(searchEventId(baseEvent));
  });

  it('changes when the event type or tenant changes', () => {
    expect(
      searchEventId({ ...baseEvent, type: 'user.registered' }),
    ).not.toBe(searchEventId(baseEvent));
    expect(
      searchEventId({ ...baseEvent, tenantId: 'tenant-2' }),
    ).not.toBe(searchEventId(baseEvent));
  });

  it('changes when the timestamp changes', () => {
    expect(
      searchEventId({ ...baseEvent, occurredAt: '2026-09-20T11:00:00.000Z' }),
    ).not.toBe(searchEventId(baseEvent));
  });

  it('is key-order sensitive on the payload (contract documented)', () => {
    const reordered = {
      ...baseEvent,
      payload: (() => {
        const { name, projectId } = baseEvent.payload as {
          name: string;
          projectId: string;
        };
        return { name, projectId };
      })(),
    };
    expect(searchEventId(reordered)).not.toBe(searchEventId(baseEvent));
  });
});