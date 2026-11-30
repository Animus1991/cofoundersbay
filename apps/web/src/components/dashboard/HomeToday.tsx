'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { BilingualText } from '@/components/common/BilingualText';
import { CfbGlyph, type CfbGlyphName } from '@/components/icons/CfbGlyph';
import { SectionSticker } from '@/components/dashboard/SectionSticker';
import { useLiveNotices, type LiveNotice } from '@/components/notifications/LiveNotices';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useAskAssistant } from '@/hooks/useAskAssistant';
import { useUnreadCounts } from '@/hooks/useUnreadCounts';
import { listNotifications } from '@/lib/api';
import { nowStartingPoints, type HomeAskNow } from '@/lib/home-ask';
import { qk } from '@/lib/query-keys';
import { readLastVisit, sinceLastVisit } from '@/lib/since-last-visit';
import { bilingualAria } from '@/lib/i18n/format';
import { cn } from '@/lib/utils';

export type TodayRow = {
  key: string;
  href: string;
  glyph: CfbGlyphName;
  en: string;
  el: string;
  count?: number;
  /** The milestone a single-overdue notice names, so /home can drop the row Continue already carries. */
  milestoneId?: string;
  ask: { en: string; el: string };
};

// An investor follow-up belongs to the round: the wallet of the Fundraising
// card, where a bar chart said "analytics" (docs §147).
const NOTICE_GLYPH: Record<string, CfbGlyphName> = { commitment: 'pact', 'follow-up': 'wallet', milestone: 'flag' };
const NOW_HREF: Record<string, string> = { 'now-intros': '/connections', 'now-messages': '/messages', 'now-notifications': '/notifications' };

const fromNotice = (notice: LiveNotice, ask?: HomeAskNow): TodayRow => ({
  key: notice.key,
  href: notice.href,
  glyph: NOTICE_GLYPH[notice.key] ?? 'bell',
  en: notice.en,
  el: notice.el,
  count: notice.count,
  milestoneId: notice.milestoneId,
  ask: ask?.prompt ?? { en: `What should I do next here: ${notice.en}`, el: `Τι να κάνω στη συνέχεια εδώ: ${notice.el}` },
});

const fromNow = (action: HomeAskNow): TodayRow => ({
  key: action.id,
  href: NOW_HREF[action.id] ?? '/notifications',
  glyph: action.glyph ?? 'bell',
  en: action.en,
  el: action.el,
  count: action.count,
  ask: action.prompt ?? { en: action.en, el: action.el },
});

/**
 * Everything that waits on the reader, in one order: a person first, because
 * someone is waiting on the other side; then what has a date; then what can
 * be read at leisure. The chips and the flash above the page said the same
 * things in three places with no order between them. Each row keeps both ways
 * in: the page itself, and asking the assistant about it.
 */
export function todayRows(notices: LiveNotice[], now: HomeAskNow[]): TodayRow[] {
  const notice = (key: string) => notices.find((item) => item.key === key);
  const action = (id: string) => now.find((item) => item.id === id);
  const rows: Array<TodayRow | null> = [
    notice('commitment') ? fromNotice(notice('commitment')!) : null,
    action('now-intros') ? fromNow(action('now-intros')!) : null,
    notice('follow-up') ? fromNotice(notice('follow-up')!, action('now-followups')) : null,
    action('now-messages') ? fromNow(action('now-messages')!) : null,
    notice('milestone') ? fromNotice(notice('milestone')!) : null,
    action('now-notifications') ? fromNow(action('now-notifications')!) : null,
  ];
  return rows.filter((row): row is TodayRow => row !== null);
}

/** What waits on the reader, in Today's order: the card here, the count on the first page. */
export function useTodayRows() {
  const counts = useUnreadCounts();
  const { notices, followUps } = useLiveNotices();
  return { rows: todayRows(notices, nowStartingPoints({ ...counts, followUps: followUps.length })) };
}

export function HomeToday() {
  const { ask } = useAskAssistant();
  const { rows } = useTodayRows();
  // After mount: the clock and the storage are the reader's, not the server's.
  const [lastVisit, setLastVisit] = useState<number | null>(null);
  useEffect(() => { setLastVisit(readLastVisit()); }, []);
  const { data: recent } = useQuery({
    queryKey: qk('notifications', 'recent'),
    queryFn: () => listNotifications({ limit: 30 }),
    enabled: lastVisit !== null,
    staleTime: 60_000,
    retry: 0,
  });
  const since = sinceLastVisit(recent?.notifications ?? [], lastVisit);
  if (rows.length === 0 && !since) return null;
  return (
    <Card data-home-today="">
      <CardContent className="space-y-2">
        <div className="flex items-center gap-2">
          <SectionSticker glyph="update" />
          <h2 className="card-title"><BilingualText en="Today" el="Σήμερα" compact /></h2>
        </div>
        {since ? <p className="text-xs text-muted-foreground" data-home-since=""><BilingualText en={since.en} el={since.el} compact wrap /></p> : null}
        {/* Two columns from lg, read row by row in the same order: one column
            ran each short line across 1,560px at 1910 and left the rest of
            the row empty (docs §147). */}
        <ul className="grid grid-cols-1 lg:grid-cols-2 lg:gap-x-8" data-today-list="">
          {rows.map((row, index) => (
            <li key={row.key} data-row="" className={cn('flex items-center gap-3 border-border py-2', index > 0 && 'border-t', index === 1 && 'lg:border-t-0')}>
              <SectionSticker glyph={row.glyph} />
              <Link href={row.href} className="tap-extend-y min-w-0 flex-1 text-sm text-foreground hover:text-primary-accessible">
                <BilingualText en={row.en} el={row.el} compact wrap />
                {/* The count as a small pill, the way the menu shows one, so
                    the eye finds it at the end of the words. */}
                {row.count ? <span className="ms-1.5 inline-flex min-w-5 justify-center rounded-full bg-muted px-1.5 text-xs font-medium tabular-nums text-muted-foreground" data-today-count="">{row.count}</span> : null}
              </Link>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="row-tool h-8 w-8 shrink-0 text-muted-foreground"
                aria-label={bilingualAria(`Ask about: ${row.en}`, `Ρωτήστε για: ${row.el}`)}
                title={bilingualAria(`Ask about: ${row.en}`, `Ρωτήστε για: ${row.el}`)}
                onClick={() => ask(row.ask)}
              >
                <CfbGlyph name="spark" className="icon-sm" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
