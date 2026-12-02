'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { BilingualText } from '@/components/common/BilingualText';
import { DateBadge } from '@/components/common/DateBadge';
import { SectionLink } from '@/components/home/SectionLink';
import { SectionSticker } from '@/components/dashboard/SectionSticker';
import { Card, CardContent } from '@/components/ui/card';
import { useDateFormat } from '@/lib/i18n/useDateFormat';
import { homeEventSections, homeEventsQuery } from '@/lib/home-events';

/**
 * The next events, in the reader's own column (docs §172): the first three of
 * the page's one upcoming read as dated rows, like the waiting card's — the
 * rest are the wall's. The badge says the date; the line under the title says
 * the weekday, the place and the reader's answer. Hidden when nothing is on;
 * all of them one tap away.
 */
export function HomeEventList({ className }: { className?: string }) {
  const fmtDate = useDateFormat();
  const { data, isLoading } = useQuery(homeEventsQuery);
  const events = homeEventSections(data?.events).side;
  if (isLoading || events.length === 0) return null;

  return (
    <section aria-labelledby="home-events" data-home-events="" className={className}>
      <Card>
        <CardContent className="space-y-1">
          <div className="flex items-baseline justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <SectionSticker glyph="calendar" />
              <h2 id="home-events" className="card-title"><BilingualText en="Coming up" el="Επόμενες εκδηλώσεις" compact /></h2>
            </div>
            <SectionLink href="/events" en="All" el="Όλες" />
          </div>
          <ul className="divide-y divide-border">
            {events.map((event) => {
              const start = new Date(event.startAt);
              const rsvp = event.viewerRsvp === 'going'
                ? { en: 'Going', el: 'Θα πάτε' }
                : event.viewerRsvp === 'interested' ? { en: 'Interested', el: 'Σας ενδιαφέρει' } : null;
              return (
                <li key={event.id}>
                  <Link
                    href={`/events/${event.id}`}
                    data-home-event={event.id}
                    className="group flex items-center gap-3 py-2.5 text-sm text-foreground transition-colors hover:text-primary-accessible"
                  >
                    <DateBadge date={start} inline size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 font-medium">{event.title}</span>
                      <span className="block text-xs text-muted-foreground">
                        {fmtDate(start, { weekday: 'long' })}
                        {event.location ? ` · ${event.location}` : event.isOnline ? <> · <BilingualText en="Online" el="Διαδικτυακά" compact /></> : null}
                        {rsvp ? <> · <BilingualText en={rsvp.en} el={rsvp.el} compact /></> : null}
                      </span>
                    </span>
                    <span data-keep-icon=""><ArrowRight className="icon-sm shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" /></span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>
    </section>
  );
}
