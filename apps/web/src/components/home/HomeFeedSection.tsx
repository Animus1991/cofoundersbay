'use client';

import { useEffect, useId, useMemo, useRef, useState, type Ref } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { BilingualText } from '@/components/common/BilingualText';
import { CardHead } from '@/components/common/CardAnatomy';
import { CoverImage } from '@/components/common/CoverImage';
import { RelativeTime } from '@/components/common/RelativeTime';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { FailedLine } from '@/components/dashboard/SectionCard';
import { SectionSticker } from '@/components/dashboard/SectionSticker';
import { SectionLink } from '@/components/home/SectionLink';
import type { MatchConnection } from '@/components/common/MatchCard';
import { getMeProfile, getPersonalizedFeed, listPrograms, searchProfiles, type SearchHit } from '@/lib/api';
import { listCommitmentCards } from '@/lib/commitments-api';
import { curateFeed, type FeedItem } from '@/lib/home-feed';
import { useDateFormat } from '@/lib/i18n/useDateFormat';
import { explainMatch, viewerFacts } from '@/lib/match-explain';
import { usePageControls, usePageList } from '@/lib/page-controls';
import { qk, queryKeys } from '@/lib/query-keys';
import { homeEventSections, homeEventsQuery } from '@/lib/home-events';
import { getUpdatesFeed } from '@/lib/updates-api';
import { cn, formatRelativeTime, initialsOf } from '@/lib/utils';

const DAY = 86_400_000;
const FIRST = 8;
/** Joined within this many days: after that someone is simply a member. */
const NEW_MEMBER_DAYS = 30;

/**
 * One entry to a card (docs §118): who, why it is here, one way in, what it
 * says, and its cover picture closing the card at a comfortable ~220px height
 * so visual cards breathe without filling a whole screen each.
 */
function FeedCard({ item, linkRef }: { item: FeedItem; linkRef?: Ref<HTMLAnchorElement> }) {
  // The whole card is one link: the words and the action line name it, so
  // there is no second, anonymous tab stop inside (docs §118).
  const id = useId();
  return (
    <article data-feed-item={item.kind}>
      {/* From sm the cover stands beside the words, the height of the card:
          a 220px band across 1070px made a picture card three text cards
          tall (docs §143). A cover that fails leaves no column (§77). */}
      <Link
        ref={linkRef}
        href={item.href}
        className="group/feed block rounded-2xl focus-ring"
        aria-labelledby={`${id}-action ${id}-title`}
      >
        <Card className="overflow-hidden transition-colors group-hover/feed:border-primary/30 sm:flex sm:items-stretch">
          <CardContent className="min-w-0 flex-1 space-y-4">
            <CardHead
              roomy
              mark={(
                <Avatar className={cn('h-11 w-11 shrink-0', item.mark.square && 'rounded-xl')} data-keep-icon="">
                  {item.mark.src ? <AvatarImage src={item.mark.src} alt="" className={item.mark.square ? 'rounded-xl' : undefined} /> : null}
                  <AvatarFallback className={cn('bg-primary/10 font-semibold text-primary-accessible', item.mark.square && 'rounded-xl')}>{initialsOf(item.mark.name)}</AvatarFallback>
                </Avatar>
              )}
              title={<span id={`${id}-title`} className="transition-colors group-hover/feed:text-primary-accessible">{item.title}</span>}
              subtitle={item.subtitle}
              meta={<BilingualText en={item.why.en} el={item.why.el} compact wrap />}
              aside={(
                <span className="flex items-center gap-3">
                  {item.when ? <span className="whitespace-nowrap text-xs card-meta text-muted-foreground"><RelativeTime date={item.when} format={formatRelativeTime} /></span> : null}
                  <span id={`${id}-action`} className="inline-flex items-center gap-1 text-sm font-medium text-primary-accessible group-hover/feed:underline">
                    <BilingualText en={item.action.en} el={item.action.el} compact />
                    <span data-keep-icon="" aria-hidden="true"><ArrowRight className="icon-sm" /></span>
                  </span>
                </span>
              )}
            />
            {item.body ? <p className="card-body line-clamp-3 max-w-[80ch] text-muted-foreground first-letter:uppercase">{item.body}</p> : null}
          </CardContent>
          <CoverImage src={item.image} className="sm:aspect-auto sm:max-h-none sm:min-h-[132px] sm:w-56 sm:shrink-0 sm:self-stretch lg:w-64" />
        </Card>
      </Link>
    </article>
  );
}

/**
 * What is happening around the reader, under the people (docs §118): one entry
 * to a row across the whole column, each saying why it is here. Only what the
 * platform really holds appears, and nothing already shown higher on the page
 * appears twice.
 */
export function HomeFeedSection({ people, shownAbove, connectionOf }: { people: readonly SearchHit[]; shownAbove: ReadonlySet<string>; /** Where the reader stands with a post's author: only a connection is "your network". */ connectionOf?: (userId: string) => MatchConnection }) {
  const fmtDate = useDateFormat();
  const [all, setAll] = useState(false);
  // "Show more" hands the keyboard to the first entry it reveals (docs §118).
  const focusNew = useRef(false);
  const firstNew = useRef<HTMLAnchorElement>(null);
  const moreId = useId();
  useEffect(() => {
    if (all && focusNew.current) {
      focusNew.current = false;
      firstNew.current?.focus();
    }
  }, [all]);
  // The feed's own reads wait until the section is near the screen: the people
  // and the steps above it are what a first visit is for.
  const section = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const node = section.current;
    if (!node || typeof IntersectionObserver === 'undefined') { setNear(true); return undefined; }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { setNear(true); observer.disconnect(); }
    }, { rootMargin: '600px 0px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const opts = { staleTime: 60_000, retry: 0, enabled: near } as const;

  const profile = useQuery({ queryKey: queryKeys.me.profile(), queryFn: getMeProfile, staleTime: 60_000, retry: 0 });
  const members = useQuery({ queryKey: qk('search', 'profiles', 'newest'), queryFn: () => searchProfiles({ sortBy: 'recent', limit: 8 }), ...opts });
  const updates = useQuery({ queryKey: qk('founder-updates', 'feed'), queryFn: getUpdatesFeed, ...opts });
  const needs = useQuery({ queryKey: qk('commitments', 'cards', 'home-feed'), queryFn: () => listCommitmentCards({}), ...opts });
  // The strip's own read, under its key: the events after its six are the
  // feed's, so the same answer serves both and nothing repeats.
  const events = useQuery(homeEventsQuery);
  const programs = useQuery({ queryKey: qk('programs', 'home-feed'), queryFn: () => listPrograms({ limit: 6 }), ...opts });
  const posts = useQuery({ queryKey: qk('feed', 'home-feed'), queryFn: () => getPersonalizedFeed({ limit: 6 }), ...opts });

  const sources = [members, updates, needs, events, programs, posts];
  const missing = sources.filter((q) => q.isError && q.data === undefined);
  const loading = !near || sources.some((q) => q.isLoading);

  const items = useMemo(() => {
    const now = Date.now();
    const list: FeedItem[] = [];
    const viewer = viewerFacts(profile.data?.profile ?? null);

    // Someone new who also fits is told once, as new.
    const fresh = (members.data?.hits ?? [])
      .filter((m) => m?.userId && m.userId !== profile.data?.profile?.userId && !shownAbove.has(m.userId))
      .filter((m) => m.createdAt != null && now - m.createdAt * 1000 <= NEW_MEMBER_DAYS * DAY)
      .slice(0, 3);
    const freshIds = new Set(fresh.map((m) => m.userId));

    people.filter((p) => p?.userId && !shownAbove.has(p.userId) && !freshIds.has(p.userId)).slice(0, 4).forEach((p, i) => {
      const reason = explainMatch(p, viewer, { nowMs: now })[0];
      list.push({
        id: `person-${p.userId}`,
        kind: 'person',
        at: -i,
        why: reason ? { en: reason.en, el: reason.el } : { en: 'Fits what you are looking for', el: 'Ταιριάζει με όσα ψάχνετε' },
        title: p.displayName ?? '',
        subtitle: p.headline ?? undefined,
        mark: { name: p.displayName ?? '', src: p.avatarUrl },
        href: `/profiles/${p.userId}`,
        action: { en: 'See profile', el: 'Προφίλ' },
      });
    });

    fresh.forEach((m) => {
      const joined = (m.createdAt as number) * 1000;
      const reason = explainMatch(m, viewer, { nowMs: now })[0];
      list.push({
        id: `member-${m.userId}`,
        kind: 'member',
        at: joined,
        why: reason ? { en: `New here. ${reason.en}`, el: `Νέο μέλος. ${reason.el}` } : { en: 'New on CoFounderBay', el: 'Νέο μέλος' },
        title: m.displayName ?? '',
        subtitle: m.headline ?? undefined,
        mark: { name: m.displayName ?? '', src: m.avatarUrl },
        href: `/profiles/${m.userId}`,
        action: { en: 'See profile', el: 'Προφίλ' },
        when: new Date(joined).toISOString(),
      });
    });

    (updates.data ?? []).forEach((u) => {
      list.push({
        id: `update-${u.id}`,
        kind: 'update',
        at: Date.parse(u.createdAt) || 0,
        why: { en: 'From a founder you follow', el: 'Από ιδρυτή που ακολουθείτε' },
        title: u.title,
        subtitle: u.author.displayName,
        body: u.body,
        mark: { name: u.author.displayName, src: u.author?.logoUrl ?? u.author?.avatarUrl, square: Boolean(u.author.logoUrl) },
        href: `/updates?update=${encodeURIComponent(u.id)}`,
        action: { en: 'Read', el: 'Ανάγνωση' },
        when: u.createdAt,
      });
    });

    (needs.data ?? []).filter((c) => !c.isMine).slice(0, 4).forEach((c) => {
      list.push({
        id: `need-${c.id}`,
        kind: 'need',
        at: Date.parse(c.updatedAt ?? c.createdAt ?? '') || 0,
        why: { en: 'Someone is looking for help', el: 'Κάποιος ζητά βοήθεια' },
        title: c.title,
        subtitle: c.owner.displayName,
        body: c.missing,
        mark: { name: c.owner.displayName, src: c.owner.avatarUrl },
        href: `/commitments/${encodeURIComponent(c.id)}`,
        action: { en: 'See the need', el: 'Δείτε την ανάγκη' },
        when: c.updatedAt ?? c.createdAt,
      });
    });

    homeEventSections(events.data?.events).feed.forEach((e, i) => {
      list.push({
        id: `event-${e.id}`,
        kind: 'event',
        at: -i,
        why: { en: 'Coming up', el: 'Έρχεται' },
        title: e.title,
        subtitle: [fmtDate(e.startAt, { weekday: 'short', day: 'numeric', month: 'short' }), e.location].filter(Boolean).join(' · '),
        // The host's photo is a person (round); without it the mark is the
        // event's own initials, which is not a person (square, docs §124Α).
        mark: { name: e.title, src: e.host?.avatarUrl, square: !e.host?.avatarUrl },
        image: e.coverImageUrl,
        href: `/events/${e.id}`,
        action: { en: 'See the event', el: 'Δείτε την εκδήλωση' },
      });
    });

    (programs.data?.programs ?? [])
      .filter((p) => p.applicationDeadline && Date.parse(p.applicationDeadline) > now)
      .slice(0, 2)
      .forEach((p, i) => {
        list.push({
          id: `program-${p.id}`,
          kind: 'program',
          at: -i,
          why: { en: 'Open for applications', el: 'Δέχεται αιτήσεις' },
          title: p.title,
          subtitle: [p.organization?.name, fmtDate(p.applicationDeadline as string, { day: 'numeric', month: 'short' })].filter(Boolean).join(' · '),
          mark: { name: p.organization?.name ?? p.title, src: p.organization?.logoUrl, square: true },
          image: p.coverImageUrl,
          href: `/programs/${p.id}`,
          action: { en: 'See the programme', el: 'Δείτε το πρόγραμμα' },
        });
      });

    (posts.data?.posts ?? []).forEach((p) => {
      list.push({
        id: `post-${p.id}`,
        kind: 'post',
        at: Date.parse(p.createdAt) || 0,
        why: connectionOf?.(p.author.id) === 'connected'
          ? { en: 'From your network', el: 'Από το δίκτυό σας' }
          : { en: 'From the community', el: 'Από την κοινότητα' },
        title: p.author.displayName,
        subtitle: p.author.headline,
        body: p.content,
        mark: { name: p.author.displayName, src: p.author.avatarUrl },
        image: p.images?.[0],
        href: '/feed',
        action: { en: 'Open the feed', el: 'Άνοιγμα ροής' },
        when: p.createdAt,
      });
    });

    return list;
  }, [profile.data, people, shownAbove, members.data, updates.data, needs.data, events.data, programs.data, posts.data, fmtDate, connectionOf]);

  const curated = useMemo(() => curateFeed(items, all ? items.length : FIRST), [items, all]);
  const more = items.length - curated.length;
  // An all-failed read is not an empty feed: publish no rows rather than zero.
  const canReportRows = !loading && (missing.length === 0 || curated.length > 0);

  // What is around the reader, as the entries say it, and the one control.
  const KIND = {
    person: { en: 'person', el: 'άνθρωπος' },
    member: { en: 'new member', el: 'νέο μέλος' },
    update: { en: 'founder update', el: 'ενημέρωση ιδρυτή' },
    need: { en: 'need card', el: 'κάρτα ανάγκης' },
    event: { en: 'event', el: 'εκδήλωση' },
    program: { en: 'programme', el: 'πρόγραμμα' },
    post: { en: 'post', el: 'ανάρτηση' },
  } as const;
  const rowOf = (item: FeedItem, lang: 'en' | 'el') => [KIND[item.kind]?.[lang], item.title, item.subtitle, item.why[lang]].filter(Boolean).join(' · ');
  usePageList([
    {
      id: 'around_you',
      labelEn: 'Around you',
      labelEl: 'Γύρω σας',
      rows: canReportRows ? curated.map((item) => rowOf(item, 'en')) : undefined,
      rowsEl: canReportRows ? curated.map((item) => rowOf(item, 'el')) : undefined,
      total: missing.length || loading ? undefined : items.length,
    },
  ]);
  usePageControls([
    {
      id: 'show_all_around_you',
      labelEn: 'Show every entry around you',
      labelEl: 'Εμφάνιση όλων των καταχωρίσεων γύρω σας',
      writes: false,
      unavailableEn: more > 0 ? undefined : loading ? 'The feed is loading.' : missing.length ? 'Some entries could not be loaded.' : 'Every entry is already shown.',
      unavailableEl: more > 0 ? undefined : loading ? 'Η ροή φορτώνεται.' : missing.length ? 'Ορισμένες καταχωρίσεις δεν φορτώθηκαν.' : 'Εμφανίζονται ήδη όλες οι καταχωρίσεις.',
      run: () => setAll(true),
    },
  ]);

  // With nothing to show the section is absent: the page above already says
  // what to do next. A failed read is not an empty feed — it says so.
  if (!loading && curated.length === 0 && missing.length === 0) return null;

  return (
    <section ref={section} className="space-y-3" aria-labelledby="home-around-you" data-home-feed="">
      <div className="flex items-baseline justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <SectionSticker glyph="feed" />
          <h2 id="home-around-you" className="card-title"><BilingualText en="Around you" el="Γύρω σας" compact /></h2>
        </div>
        <SectionLink href="/feed" en="The whole feed" el="Όλη η ροή" />
      </div>
      <div className="space-y-4" id={moreId} data-home-quiet="">
        {loading && curated.length === 0
          ? [0, 1, 2].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)
          : curated.map((item, i) => <FeedCard key={item.id} item={item} linkRef={i === FIRST ? firstNew : undefined} />)}
      </div>
      {missing.length > 0 ? (
        <FailedLine
          en="Some updates could not be loaded."
          el="Ορισμένες ενημερώσεις δεν φορτώθηκαν."
          busy={missing.some((q) => q.isFetching)}
          onRetry={() => { missing.forEach((q) => void q.refetch()); }}
        />
      ) : null}
      {more > 0 ? (
        <div className="flex justify-center pt-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => { focusNew.current = true; setAll(true); }}
            aria-controls={moreId}
            data-feed-more=""
          >
            <BilingualText en={`Show ${more} more`} el={`Δείτε ${more} ακόμη`} compact />
          </Button>
        </div>
      ) : null}
    </section>
  );
}
