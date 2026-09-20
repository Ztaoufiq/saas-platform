import { createHash } from 'node:crypto';
import type { SearchIndexedEvent } from './search-indexed-event';

// Stable dedup eventId: derived from event fields so a redelivery of the same
// logical event shares the same id. The payload digest disambiguates two
// events sharing type + timestamp. The digest is computed over the JSON
// string, which is key-order sensitive: producers build payloads with a
// stable literal key order (preserved end-to-end by the queue transport).
export function searchEventId(event: SearchIndexedEvent): string {
  const digest = createHash('sha256')
    .update(JSON.stringify(event.payload))
    .digest('hex')
    .slice(0, 16);
  return `${event.tenantId}:${event.type}:${event.occurredAt}:${digest}`;
}