'use client';

import { useEffect, useId, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { BilingualText } from '@/components/common/BilingualText';
import { CardHead } from '@/components/common/CardAnatomy';
import { CoverImage } from '@/components/common/CoverImage';
import { EmptyState } from '@/components/common/EmptyState';
import { RelativeTime } from '@/components/common/RelativeTime';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { FailedLine } from '@/components/dashboard/SectionCard';
import { SectionSticker } from '@/components/dashboard/SectionSticker';
import { SectionLink } from '@/components/home/SectionLink';
import type { MatchConnection } from '@/components/common/MatchCard';
import { POST_TYPE_CONFIG } from '@/components/feed/PostCard';
import { useStoredUser } from '@/hooks/useStoredUser';
import { getMeProfile, getPersonalizedFeed, listPrograms, searchProfiles, type FeedPost, type SearchHit } from '@/lib/api';
import { listCommitmentCards } from '@/lib/commitments-api';
import { authorRelation, curateFeed, filterFeed, type FeedItem, type FeedTab } from '@/lib/home-feed';
import { bilingualAria } from '@/lib/i18n/format';
import { translate } from '@/lib/i18n/translate';
import { useDateFormat } from '@/lib/i18n/useDateFormat';
import { explainMatch, viewerFacts } from '@/lib/match-explain';
import { choiceControl, usePageControls, usePageList } from '@/lib/page-controls';
import { qk, queryKeys } from '@/lib/query-keys';
import { homeAudience } from '@/lib/role-home';
import { homeEventSections, homeEventsQuery } from '@/lib/home-events';
import { getFollowing, getUpdatesFeed } from '@/lib/updates-api';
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
  const subtitle = item.place
    ? <>{item.subtitle ? <>{item.subtitle} · </> : null}<span>{item.place}</span></>
    : item.subtitle;
  // What members wrote is read at the text's own ink; a line the platform
  // composed stays quiet (docs §173).
  const authored = item.kind === 'post' || item.kind === 'update' || item.kind === 'need';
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
        <Card className="card-interactive overflow-hidden sm:flex sm:items-stretch">
          <CardContent className="min-w-0 flex-1 space-y-3">
            <CardHead
              mark={(
                <Avatar className={cn('h-11 w-11 shrink-0', item.mark.square && 'rounded-xl')} data-keep-icon="">
                  {item.mark.src ? <AvatarImage src={item.mark.src} alt="" className={item.mark.square ? 'rounded-xl' : undefined} /> : null}
                  <AvatarFallback className={cn('bg-primary/10 font-semibold text-primary-accessible', item.mark.square && 'rounded-xl')}>{initialsOf(item.mark.name)}</AvatarFallback>
                </Avatar>
              )}
              title={<span id={`${id}-title`} className="transition-colors group-hover/feed:text-primary-accessible">{item.title}</span>}
              subtitle={subtitle}
              // When it happened is part of why it is here: «Από ιδρυτή που
              // ακολουθείτε · πριν 2 ημ.». Two grey words in the corner read as
              // one phrase (docs §174).
              meta={(
                <>
                  <BilingualText en={item.why.en} el={item.why.el} compact wrap />
                  {item.when ? <> · <span className="whitespace-nowrap"><RelativeTime date={item.when} format={formatRelativeTime} /></span></> : null}
                </>
              )}
              asideStays
              aside={(
                <span className="flex items-center gap-3">
                  {/* The whole card is the link, so its action is the word
                      alone: not a framed button inside a frame (docs §172,
                      §173), and no arrow (the owner, docs §174). On a phone
                      the card is plainly the thing to tap; the word stays for
                      a screen reader and the title keeps the width. */}
                  <span id={`${id}-action`} className="whitespace-nowrap text-xs font-medium text-muted-foreground transition-colors group-hover/feed:text-primary-accessible max-sm:sr-only" data-feed-action="">
                    <BilingualText en={item.action.en} el={item.action.el} compact />
                  </span>
                </span>
              )}
            />
            {item.body ? <p className={cn('card-body line-clamp-3 max-w-[80ch] first-letter:uppercase sm:ps-14', authored ? 'text-foreground' : 'text-muted-foreground')} data-feed-body="">{item.body}</p> : null}
          </CardContent>
          <CoverImage src={item.image} className="sm:aspect-auto sm:max-h-none sm:min-h-[132px] sm:w-56 sm:shrink-0 sm:self-stretch lg:w-64" />
        </Card>
      </Link>
    </article>
  );
}

const TABS = {
  for_you: { en: 'For you', el: 'Για εσάς' },
  network: { en: 'My network', el: 'Το δίκτυό μου' },
  orgs: { en: 'Organisations', el: 'Φορείς' },
} as const;

const RELATION_WHY = {
  self: { en: 'Your post', el: 'Η ανάρτησή σας' },
  connection: { en: 'From a connection', el: 'Από σύνδεσή σας' },
  following: { en: 'From someone you follow', el: 'Από μέλος που ακολουθείτε' },
  community: { en: 'From the community', el: 'Από την κοινότητα' },
} as const;

/**
 * What is happening around the reader — the wall (docs §173): the posts,
 * updates, needs, programmes and events the platform really holds, each
 * saying why it is here. The tabs keep the same list: everything, the
 * reader's network (connections and people they follow), or what
 * organisations publish. Nothing already shown higher on the page appears
 * twice.
 */
export function HomeFeedSection({ people, shownAbove, connectionOf, myId, myPosts, lead }: {
  people: readonly SearchHit[];
  shownAbove: ReadonlySet<string>;
  /** Where the reader stands with an author: a connection is "your network". */
  connectionOf?: (userId: string) => MatchConnection;
  myId: string | null;
  /** What the reader just posted this session: it leads the wall. */
  myPosts: readonly FeedPost[];
  /** The assistant's suggestion card, on the For you view only. */
  lead?: ReactNode;
}) {
  const fmtDate = useDateFormat();
  const me = useStoredUser();
  const [tab, setTab] = useState<FeedTab>('for_you');
  const [all, setAll] = useState(false);
  const pickTab = (next: FeedTab) => { setTab(next); setAll(false); };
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

  const profile = useQuery({ queryKey: queryKeys.me.profile(), queryFn: getMeProfile, staleTime: 60_000, retry: 0 });
  const members = useQuery({ queryKey: qk('search', 'profiles', 'newest'), queryFn: () => searchProfiles({ sortBy: 'recent', limit: 8 }), staleTime: 60_000, retry: 0 });
  const updates = useQuery({ queryKey: qk('founder-updates', 'feed'), queryFn: getUpdatesFeed, staleTime: 60_000, retry: 0 });
  const needs = useQuery({ queryKey: qk('commitments', 'cards', 'home-feed'), queryFn: () => listCommitmentCards({}), staleTime: 60_000, retry: 0 });
  // The side list's own read, under its key: the events after its three are
  // the wall's, so the same answer serves both and nothing repeats.
  const events = useQuery(homeEventsQuery);
  const programs = useQuery({ queryKey: qk('programs', 'home-feed'), queryFn: () => listPrograms({ limit: 6 }), staleTime: 60_000, retry: 0 });
  const posts = useQuery({ queryKey: qk('feed', 'home-feed'), queryFn: () => getPersonalizedFeed({ limit: 6 }), staleTime: 60_000, retry: 0 });
  // Who the reader follows (the My network tab reads them too) and, only
  // while that tab is open, the network-scoped posts read.
  const following = useQuery({ queryKey: qk('follows', 'list'), queryFn: getFollowing, staleTime: 60_000, retry: 0 });
  const networkPosts = useQuery({ queryKey: qk('feed', 'home-feed', 'network'), queryFn: () => getPersonalizedFeed({ limit: 6, scope: 'following' }), staleTime: 60_000, retry: 0, enabled: tab === 'network' });

  const sources = tab === 'network'
    ? [members, updates, needs, events, programs, posts, following, networkPosts]
    : [members, updates, needs, events, programs, posts, following];
  const missing = sources.filter((q) => q.isError && q.data === undefined);
  const loading = sources.some((q) => q.isLoading);

  const items = useMemo(() => {
    const now = Date.now();
    const list: FeedItem[] = [];
    const viewer = viewerFacts(profile.data?.profile ?? null);
    const relCtx = {
      myId,
      connected: (id: string) => connectionOf?.(id) === 'connected',
      followed: new Set((following.data ?? []).map((p) => p.id)),
    };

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

    // Updates come only from people the reader follows — always network.
    (updates.data ?? []).forEach((u) => {
      list.push({
        id: `update-${u.id}`,
        kind: 'update',
        at: Date.parse(u.createdAt) || 0,
        network: true,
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
      const relation = authorRelation(c.owner.id, relCtx);
      list.push({
        id: `need-${c.id}`,
        kind: 'need',
        at: Date.parse(c.updatedAt ?? c.createdAt ?? '') || 0,
        network: relation === 'connection' || relation === 'following',
        why: relation === 'connection'
          ? { en: 'A connection is looking for help', el: 'Σύνδεσή σας ζητά βοήθεια' }
          : relation === 'following'
            ? { en: 'Someone you follow is looking for help', el: 'Μέλος που ακολουθείτε ζητά βοήθεια' }
            : { en: 'Someone is looking for help', el: 'Κάποιος ζητά βοήθεια' },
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
        org: true,
        why: { en: 'Event', el: 'Εκδήλωση' },
        title: e.title,
        subtitle: fmtDate(e.startAt, { weekday: 'short', day: 'numeric', month: 'short' }),
        place: e.location ?? undefined,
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
      .forEach((p, i) => {
        const deadline = fmtDate(p.applicationDeadline as string, { day: 'numeric', month: 'short' });
        list.push({
          id: `program-${p.id}`,
          kind: 'program',
          at: -i,
          org: true,
          why: { en: `Programme · open for applications until ${deadline}`, el: `Πρόγραμμα · δέχεται αιτήσεις έως ${deadline}` },
          title: p.title,
          subtitle: p.organization?.name ?? undefined,
          mark: { name: p.organization?.name ?? p.title, src: p.organization?.logoUrl, square: true },
          image: p.coverImageUrl,
          href: `/programs/${p.id}`,
          action: { en: 'See the programme', el: 'Δείτε το πρόγραμμα' },
        });
      });

    // The reader's own posts lead, then — only on My network — that scoped
    // read's posts, then the wall's. The first copy of an id wins, and a
    // cached tab read cannot change For you (docs §173).
    const mergedPosts: { post: FeedPost; self: boolean }[] = [];
    const seenPosts = new Set<string>();
    for (const [source, self] of [[myPosts, true], [tab === 'network' ? networkPosts.data?.posts ?? [] : [], false], [posts.data?.posts ?? [], false]] as const) {
      for (const post of source) {
        if (seenPosts.has(post.id)) continue;
        seenPosts.add(post.id);
        mergedPosts.push({ post, self });
      }
    }

    mergedPosts.forEach(({ post: p, self }) => {
      const relation = self ? 'self' : authorRelation(p.author?.id, relCtx);
      const kindLabel = p.type !== 'update' ? POST_TYPE_CONFIG[p.type] : null;
      const why = RELATION_WHY[relation];
      list.push({
        id: `post-${p.id}`,
        kind: 'post',
        at: Date.parse(p.createdAt) || 0,
        network: relation !== 'community',
        org: homeAudience(p.author?.role) === 'org',
        pinned: self,
        why: kindLabel
          ? { en: `${kindLabel.label} · ${why.en}`, el: `${kindLabel.labelEl} · ${why.el}` }
          : { ...why },
        title: self ? (me?.displayName ?? p.author.displayName) : p.author.displayName,
        subtitle: p.author.headline,
        body: p.content,
        mark: { name: self ? (me?.displayName ?? p.author.displayName) : p.author.displayName, src: self ? (me?.avatarUrl ?? p.author.avatarUrl) : p.author.avatarUrl },
        image: p.images?.[0],
        href: `/feed?post=${encodeURIComponent(p.id)}`,
        action: { en: 'See the post', el: 'Δείτε την ανάρτηση' },
        when: p.createdAt,
      });
    });

    return list;
  }, [profile.data, people, shownAbove, members.data, updates.data, needs.data, events.data, programs.data, posts.data, networkPosts.data, following.data, myPosts, myId, me, fmtDate, connectionOf, tab]);

  const visible = useMemo(() => filterFeed(items, tab), [items, tab]);
  const curated = useMemo(() => curateFeed(visible, all ? visible.length : FIRST), [visible, all]);
  const more = visible.length - curated.length;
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
  const rowOf = (item: FeedItem, lang: 'en' | 'el') => [
    KIND[item.kind]?.[lang],
    item.title,
    item.subtitle,
    item.place ? (lang === 'el' ? translate('el', item.place) : item.place) : null,
    item.why[lang],
  ].filter(Boolean).join(' · ');
  usePageList([
    {
      id: 'around_you',
      labelEn: `Around you — ${TABS[tab].en}`,
      labelEl: `Γύρω σας — ${TABS[tab].el}`,
      rows: canReportRows ? curated.map((item) => rowOf(item, 'en')) : undefined,
      rowsEl: canReportRows ? curated.map((item) => rowOf(item, 'el')) : undefined,
      total: missing.length || loading ? undefined : visible.length,
    },
  ]);
  usePageControls([
    choiceControl('around_you_view', 'Around you: show', 'Γύρω σας: προβολή', [
      { value: 'for_you', en: 'For you', el: 'Για εσάς' },
      { value: 'network', en: 'My network', el: 'Το δίκτυό μου' },
      { value: 'orgs', en: 'Organisations', el: 'Φορείς' },
    ], tab, (v) => pickTab(v as FeedTab)),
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

  const empty = {
    for_you: {
      title: { en: 'Nothing around you yet', el: 'Τίποτα γύρω σας ακόμη' },
      description: { en: 'Share something above, or see who fits what you are looking for.', el: 'Μοιραστείτε κάτι παραπάνω, ή δείτε ποιοι ταιριάζουν με όσα ψάχνετε.' },
      href: '/matches',
      action: { en: 'See people', el: 'Δείτε ανθρώπους' },
      illustration: undefined,
    },
    network: {
      title: { en: 'Nothing from your network yet', el: 'Τίποτα από το δίκτυό σας ακόμη' },
      description: { en: 'Updates and posts by your connections and the people you follow appear here.', el: 'Εδώ εμφανίζονται οι ενημερώσεις και οι αναρτήσεις των συνδέσεών σας και όσων ακολουθείτε.' },
      href: '/discover',
      action: { en: 'Find people', el: 'Εύρεση ατόμων' },
      illustration: 'connection' as const,
    },
    orgs: {
      title: { en: 'No open programme or event right now', el: 'Κανένα ανοιχτό πρόγραμμα ή εκδήλωση αυτή τη στιγμή' },
      description: { en: 'Organisations post programmes open for applications and upcoming events here.', el: 'Οι φορείς δημοσιεύουν εδώ προγράμματα που δέχονται αιτήσεις και επερχόμενες εκδηλώσεις.' },
      href: '/programs',
      action: { en: 'See programmes', el: 'Δείτε τα προγράμματα' },
      illustration: undefined,
    },
  }[tab];

  return (
    <section className="space-y-3" aria-labelledby="home-around-you" data-home-feed="">
      <Tabs value={tab} onValueChange={(v) => pickTab(v as FeedTab)}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex min-w-0 items-center gap-2">
            <SectionSticker glyph="feed" />
            <h2 id="home-around-you" className="card-title"><BilingualText en="Around you" el="Γύρω σας" compact /></h2>
          </div>
          <TabsList className="order-last w-full sm:order-none sm:w-auto" aria-label={bilingualAria('Show', 'Προβολή')}>
            {(Object.keys(TABS) as FeedTab[]).map((value) => (
              <TabsTrigger key={value} value={value}><BilingualText en={TABS[value].en} el={TABS[value].el} compact /></TabsTrigger>
            ))}
          </TabsList>
          <SectionLink href="/feed" en="The whole feed" el="Όλη η ροή" className="ms-auto" arrow={false} />
        </div>
      </Tabs>
      {tab === 'for_you' ? lead : null}
      <div className="space-y-4" id={moreId} data-home-quiet="">
        {loading && curated.length === 0 ? (
          [0, 1, 2].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)
        ) : curated.length > 0 ? (
          curated.map((item, i) => <FeedCard key={item.id} item={item} linkRef={i === FIRST ? firstNew : undefined} />)
        ) : missing.length === 0 ? (
          <EmptyState
            size="sm"
            illustration={empty.illustration ?? 'default'}
            title={<BilingualText en={empty.title.en} el={empty.title.el} />}
            description={<BilingualText en={empty.description.en} el={empty.description.el} />}
            action={(
              <Button variant="secondary" size="sm" asChild>
                <Link href={empty.href}><BilingualText en={empty.action.en} el={empty.action.el} compact /></Link>
              </Button>
            )}
          />
        ) : null}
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
