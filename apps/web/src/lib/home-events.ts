import { listEvents, type EventItem } from '@/lib/api';
import { qk } from '@/lib/query-keys';

/**
 * The one upcoming-events read /home makes (docs §142, §173): the side list
 * takes the first three, the wall the next six — one cache entry, so the
 * page asks the API once. It is deliberately not the /events catalog key,
 * which reads far more.
 */
const SIDE = 3;
const LIMIT = SIDE + 6;

export const homeEventsQuery = {
  queryKey: qk('events', 'home', { scope: 'upcoming', limit: LIMIT }),
  queryFn: () => listEvents({ scope: 'upcoming', limit: LIMIT }),
  staleTime: 60_000,
  retry: 0,
} as const;

export function homeEventSections(events: readonly EventItem[] = []) {
  return { side: events.slice(0, SIDE), feed: events.slice(SIDE, LIMIT) };
}
