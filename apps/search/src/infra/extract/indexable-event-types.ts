/**
 * Event types covered by the search index (users, projects, invoices).
 *
 * Non-indexable events (e.g. `subscription.*`) are skipped by the processor
 * WITHOUT being failed, so they never retry nor dead-letter: the enricher does
 * not support them by design.
 */
export const INDEXABLE_EVENT_TYPES: ReadonlySet<string> = new Set<string>([
  'user.registered',
  'project.created',
  'invoice.created',
  'invoice.paid',
  'invoice.failed',
]);