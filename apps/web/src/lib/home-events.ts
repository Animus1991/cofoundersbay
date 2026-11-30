import { listEvents, type EventItem } from '@/lib/api';
import { qk } from '@/lib/query-keys';

/**
 * The one upcoming-events read /home makes (docs §142): the strip takes the
 * first six, the suggestion the same six, the feed the next three — one
 * cache entry, so the page asks the API once. It is deliberately not the
 * /events catalog key, which reads far more.
 */
const STRIP = 6;
const LIMIT = STRIP + 3;

export const homeEventsQuery = {
  queryKey: qk('events', 'home', { scope: 'upcoming', limit: LIMIT }),
  queryFn: () => listEvents({ scope: 'upcoming', limit: LIMIT }),
  staleTime: 60_000,
  retry: 0,
} as const;

export function homeEventSections(events: readonly EventItem[] = []) {
  return { strip: events.slice(0, STRIP), feed: events.slice(STRIP, LIMIT) };
}
