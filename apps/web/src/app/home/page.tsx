'use client';

import { Suspense, useMemo } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Check, Circle } from 'lucide-react';
import { BilingualText } from '@/components/common/BilingualText';
import { CfbFigure, type CfbFigureId } from '@/components/illustrations/CfbCast';
import { FailedLine } from '@/components/dashboard/SectionCard';
import { SectionSticker } from '@/components/dashboard/SectionSticker';
import { EmptyIllustration } from '@/components/common/EmptyIllustration';
import { HomeAskHero } from '@/components/dashboard/HomeAskHero';
import { HomeContinuationCard, useHomeContinuation } from '@/components/home/HomeContinue';
import { HomeEventList } from '@/components/home/HomeEventList';
import { HomeAssistantSuggestion } from '@/components/home/HomeAssistantSuggestion';
import { SectionLink } from '@/components/home/SectionLink';
import { useTodayRows } from '@/components/dashboard/HomeToday';
import { dedupeWaitingRows, waitingTotal } from '@/lib/home-waiting';
import { HomeFeedSection } from '@/components/home/HomeFeedSection';
import { HomePeople } from '@/components/home/HomePeople';
import { FeedPostComposer } from '@/components/feed/FeedPostComposer';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useRoleOptional } from '@/contexts/RoleContext';
import { useConnectionWith } from '@/hooks/useConnectionWith';
import { useFeedPublish } from '@/hooks/useFeedPublish';
import { useStickyTop } from '@/hooks/useStickyTop';
import { useStoredUser } from '@/hooks/useStoredUser';
import { getMeProfile, getRecommendations, listNotifications } from '@/lib/api';
import { viewerFacts } from '@/lib/match-explain';
import { usePageControls, usePageList } from '@/lib/page-controls';
import { qk, queryKeys } from '@/lib/query-keys';
import { HOME_COPY, homeAudience, memberRole, overviewPathFor, saysWhatTheyWant } from '@/lib/role-home';
import { cn } from '@/lib/utils';

/* The cast's own member for each audience — provider and org read as the
   builder. */
const AUDIENCE_FIGURE: Record<string, CfbFigureId> = {
  founder: 'founder',
  mentor: 'mentor',
  provider: 'mentor',
  investor: 'investor',
  org: 'builder',
};

const PEOPLE_ON_TOP = 3;
const WAITING_ON_TOP = 3;

/**
 * The first page (docs §118-119, §173), the same shape for every member: one
 * sentence on what they came for, then — on a phone — what is in progress,
 * what waits on them, the steps while any are left, the people who fit, the
 * composer and the wall of what is happening around them, and the events
 * ahead (docs §173: the people the hero promises came after the whole wall).
 * From xl the wall takes the left two-thirds and the reader's own column sits
 * at the right, sticky. The working detail is on Overview.
 */
function Home() {
  const params = useSearchParams();
  const router = useRouter();
  const storedUser = useStoredUser();
  const myId = storedUser?.id ?? null;
  const roleContext = useRoleOptional();
  const role = memberRole(roleContext?.primaryRole, storedUser?.role);
  const audience = homeAudience(role);
  const copy = HOME_COPY[audience];
  const { rows } = useTodayRows();
  const continuation = useHomeContinuation();
  const waitingRows = dedupeWaitingRows(rows, continuation?.kind === 'milestone' ? continuation.id : null);
  // The unread notifications, only to tell which of them another row already
  // counts (docs §174). Under the notifications key, so marking one read
  // anywhere refreshes this too.
  const unreadNotes = useQuery({
    queryKey: qk('notifications', 'unread', 'home'),
    queryFn: () => listNotifications({ unread: true, limit: 50 }),
    enabled: waitingRows.some((row) => row.key === 'now-notifications'),
    staleTime: 60_000,
    retry: 0,
  });
  const profileQuery = useQuery({ queryKey: queryKeys.me.profile(), queryFn: getMeProfile, staleTime: 60_000, retry: 0 });
  const { data: profile, isLoading: profileLoading } = profileQuery;
  // The key /matches and the founder dashboard read, so the three lists agree.
  const peopleQuery = useQuery({
    queryKey: qk('recommendations', 'matches', { limit: 50 }),
    queryFn: () => getRecommendations({ limit: 50 }),
    staleTime: 3 * 60_000,
    retry: 0,
  });
  const { data: recommendations, isLoading: peopleLoading } = peopleQuery;
  const { connectionWith, connectionOf, settled } = useConnectionWith(Boolean(myId), myId);
  const { publish, composed } = useFeedPublish();
  const sideRef = useStickyTop<HTMLDivElement>();

  const me = profile?.profile;
  const steps = [
    { key: 'looking', done: saysWhatTheyWant(audience, me), en: copy.want.en, el: copy.want.el, href: '/profile/edit' },
    { key: 'profile', done: Boolean(me?.displayName && me?.headline && me?.avatarUrl), en: 'Add your photo and what you do', el: 'Βάλτε φωτογραφία και τι κάνετε', href: '/profile/edit' },
    { key: 'connect', done: [...connectionWith.values()].some((link) => link.state === 'connected'), en: 'Connect with one person', el: 'Συνδεθείτε με έναν άνθρωπο', href: '/matches' },
  ];
  const doneCount = steps.filter((step) => step.done).length;
  // Finished steps go, once the account is known: a founder who has done them
  // must not see them flash. `?first=1` shows them anyway, as a new account does.
  const showSteps = profile !== undefined && settled && (params?.get('first') === '1' || doneCount < steps.length);

  // A brand-new account's welcome notice is not something waiting on them.
  const waiting = waitingRows.length;
  // The title counts things, each once (the owner's choice, docs §174): the
  // rows' own counts, and only the notifications no other row counts.
  const waitingThings = waitingTotal(waitingRows, unreadNotes.data?.notifications);
  const showWaiting = waitingRows.some((row) => row.key !== 'now-notifications') || (waiting > 0 && !showSteps);
  const visibleWaiting = waitingRows.slice(0, WAITING_ON_TOP);

  // What waits, as the card shows it - never more rows than the card has.
  usePageList([
    // The one thing in progress, as its card names it (docs §173).
    ...(continuation ? [{
      id: 'in_progress',
      labelEn: 'In progress',
      labelEl: 'Σε εξέλιξη',
      rows: [`${continuation.kind === 'board' ? 'research board' : 'milestone'} · ${continuation.title}`],
      rowsEl: [`${continuation.kind === 'board' ? 'πίνακας έρευνας' : 'ορόσημο'} · ${continuation.title}`],
    }] : []),
    ...(showWaiting ? [{
      id: 'waiting_on_you',
      labelEn: 'Waiting on you',
      labelEl: 'Σας περιμένουν',
      rows: visibleWaiting.map((row) => `${row.en}${row.count ? ` ${row.count}` : ''}`),
      rowsEl: visibleWaiting.map((row) => `${row.el}${row.count ? ` ${row.count}` : ''}`),
      total: waiting,
    }] : []),
  ]);
  usePageControls([
    {
      id: 'open_waiting',
      labelEn: 'Open what is waiting on you',
      labelEl: 'Άνοιγμα όσων σας περιμένουν',
      writes: false,
      unavailableEn: showWaiting ? undefined : 'There is no attention list on this page.',
      unavailableEl: showWaiting ? undefined : 'Δεν εμφανίζεται λίστα εκκρεμοτήτων σε αυτή τη σελίδα.',
      run: () => router.push(overviewPathFor(role)),
    },
  ]);

  // A failed read is not an empty list: the block says so and offers the retry.
  const unreadPeople = peopleQuery.isError && recommendations === undefined;
  const unreadProfile = profileQuery.isError && profile === undefined;

  const people = useMemo(() => recommendations?.suggestions ?? [], [recommendations]);
  const shownAbove = useMemo(
    () => new Set(people.filter((person) => person?.userId).slice(0, PEOPLE_ON_TOP).map((person) => person.userId)),
    [people],
  );
  const viewer = viewerFacts(profile?.profile ?? null);
  const loading = profileLoading || peopleLoading;
  // The empty card's call-to-action, only while the steps are not already
  // asking for the same thing.
  const peopleEmptyButton = !showSteps;
  const peopleBlock = loading ? (
    <div className="space-y-2 pt-2">
      {[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 rounded-xl" />)}
    </div>
  ) : people.length > 0 ? (
    <HomePeople matches={people} viewer={viewer} myId={myId} limit={PEOPLE_ON_TOP} />
  ) : unreadPeople || unreadProfile ? (
    // A failed read is not an empty list: the card says so and offers the retry.
    <div className="pt-2">
      <FailedLine
        en={unreadPeople ? 'Suggested people could not be loaded.' : 'Your profile could not be loaded.'}
        el={unreadPeople ? 'Δεν φορτώθηκαν τα προτεινόμενα άτομα.' : 'Δεν φορτώθηκε το προφίλ σας.'}
        busy={unreadPeople ? peopleQuery.isFetching : profileQuery.isFetching}
        onRetry={() => void (unreadPeople ? peopleQuery : profileQuery).refetch()}
      />
    </div>
  ) : (
    <div className="flex items-start gap-4 pt-2">
      {/* The same mark the empty states carry — this card is one. */}
      <div data-keep-icon="" className="h-14 w-14 shrink-0 text-muted-foreground">
        <EmptyIllustration type="connection" />
      </div>
      <div className="min-w-0 flex-1 space-y-3">
        <p className="card-body text-muted-foreground">
          <BilingualText en={`${copy.want.en}, and the people who fit will appear here.`} el={`${copy.want.el} και εδώ θα εμφανιστούν οι άνθρωποι που ταιριάζουν.`} wrap />
        </p>
        {peopleEmptyButton ? (
          <Button size="sm" asChild>
            <Link href="/profile/edit"><BilingualText en={copy.want.en} el={copy.want.el} compact /></Link>
          </Button>
        ) : null}
      </div>
    </div>
  );

  const peopleCard = (
    <section aria-labelledby="home-people" className="order-5 min-w-0">
      <Card>
        <CardContent className="space-y-1">
          <div className="flex items-baseline justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <SectionSticker glyph="people" />
              <h2 id="home-people" className="card-title"><BilingualText en="People who fit" el="Άνθρωποι που ταιριάζουν" compact wrap /></h2>
            </div>
            <SectionLink href="/matches" en="All" el="Όλοι" />
          </div>
          {/* Many names on one page: medium weight, so the section titles lead. */}
          <div data-home-quiet="">{peopleBlock}</div>
        </CardContent>
      </Card>
    </section>
  );

  const stepsSection = showSteps ? (
    <section aria-labelledby="home-steps">
      <Card>
        <CardContent className="space-y-3">
          <div className="flex items-baseline justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <SectionSticker glyph="flag" />
              <h2 id="home-steps" className="card-title"><BilingualText en="To begin" el="Για να ξεκινήσετε" compact /></h2>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <span className="text-xs tabular-nums text-muted-foreground">
                <BilingualText en={`${doneCount} of ${steps.length}`} el={`${doneCount} από ${steps.length}`} compact />
              </span>
              {/* The member's own figure — an org reads as the builder. */}
              <span data-keep-icon="" className="self-center text-muted-foreground">
                <CfbFigure id={AUDIENCE_FIGURE[audience] ?? 'builder'} className="h-16 w-14" />
              </span>
            </div>
          </div>
          <ol className="divide-y divide-border">
            {steps.map((step) => (
              <li key={step.key}>
                <Link href={step.href} className="flex items-center gap-3 py-2.5 text-sm transition-colors hover:text-primary-accessible" data-home-step={step.done ? 'done' : 'open'}>
                  <span data-keep-icon="" className={cn('shrink-0', step.done ? 'text-status-success' : 'text-muted-foreground')}>
                    {step.done ? <Check className="h-4 w-4" aria-hidden="true" /> : <Circle className="h-4 w-4" aria-hidden="true" />}
                  </span>
                  <span className={cn('min-w-0', step.done && 'text-muted-foreground')}>
                    <BilingualText en={step.en} el={step.el} compact wrap />
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
    </section>
  ) : null;

  // The sentence is the role's: wait for it rather than show a founder's to a mentor.
  if (roleContext?.isLoading) {
    return (
      <AppShell askAi={false}>
        <div className="space-y-6">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      title={copy.title.en}
      titleEl={copy.title.el}
      description={copy.description.en}
      descriptionEl={copy.description.el}
      titleSrOnly
      askAi={false}
    >
      {/* The hero spans the page (docs §144); under it, two columns from xl
          (§131.2, §142, §173): the composer and the wall on the left, the
          reader's own column on the right — what is in progress, what waits,
          the steps, the people who fit, the events ahead. The right column is
          one stack of its own, so a short card there no longer stretches or
          pushes the row beside it. On a phone that stack is `display:
          contents` and the order utilities keep the one-column priority
          order: hero, in progress, waiting, steps, people, composer and wall,
          events. */}
      {/* Two columns from xl, 2:1, and the reader's column never under 340px:
          at 1280 it was 311px and the people card ran to 532px, each row
          wrapped two or three times. The page is no wider than 1440px and
          centred, so a line on a wide screen stays near 120 characters
          rather than 135 (the owner, docs §184). */}
      <div className="mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(340px,1fr)]" data-home-page="">
        {/* The greeting leads the brand card: one «Καλημέρα, …», the one-line
            purpose, the question field and three starting points (docs §131.2). */}
        <div className="order-1 min-w-0 xl:col-span-2">
          <HomeAskHero
            role={audience === 'org' ? 'incubator' : audience}
            hero
            plain
            name={me?.displayName ?? storedUser?.displayName ?? null}
            purposeEn={copy.description.en}
            purposeEl={copy.description.el}
          />
        </div>
        {/* Sticky from xl (docs §143, §173): taller than the window it scrolls
            with the page until its last card shows and holds there
            (`useStickyTop`). As an inner scroller it hid the events list at
            1280×800 and 1440×900. */}
        <div ref={sideRef} className="contents xl:sticky xl:top-[var(--sticky-top,5rem)] xl:col-start-2 xl:row-start-2 xl:flex xl:flex-col xl:gap-6 xl:self-start" data-home-side="">
          {/* The one thing in progress, straight under the hero on a phone.
              One row, one verb. */}
          {continuation ? (
            <div className="order-2 min-w-0">
              <HomeContinuationCard target={continuation} />
            </div>
          ) : null}
          {/* What waits, here and not one page away: the first three in Today's
              order (a person first), each row its own way in; the rest on Overview. */}
          {showWaiting ? (
            <section aria-labelledby="home-waiting" data-home-waiting="" className="order-3 min-w-0">
              <Card>
                <CardContent className="space-y-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <SectionSticker glyph="bell" tint="warning" />
                      <h2 id="home-waiting" className="card-title">
                        <BilingualText en={`${waitingThings} ${waitingThings === 1 ? 'thing is' : 'things are'} waiting on you`} el={waitingThings === 1 ? 'Σας περιμένει 1 πράγμα' : `Σας περιμένουν ${waitingThings} πράγματα`} compact wrap />
                      </h2>
                    </div>
                    {waiting > WAITING_ON_TOP ? (
                      // The title says how many; the link says where the rest are.
                      <SectionLink href={overviewPathFor(role)} en="All" el="Όλα" data-home-waiting-all="" />
                    ) : null}
                  </div>
                  <ul className="divide-y divide-border">
                    {visibleWaiting.map((row) => (
                      <li key={row.key}>
                        <Link href={row.href} className="group flex items-center gap-3 py-2.5 text-sm text-foreground transition-colors hover:text-primary-accessible" data-home-waiting-row={row.key}>
                          <SectionSticker glyph={row.glyph} />
                          <span className="min-w-0 flex-1">
                            <BilingualText en={row.en} el={row.el} compact wrap />
                            {row.count ? <span className="ml-1.5 tabular-nums text-muted-foreground">{row.count}</span> : null}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            </section>
          ) : null}
          {stepsSection ? <div className="order-4 min-w-0">{stepsSection}</div> : null}
          {peopleCard}
          <HomeEventList className="order-7 min-w-0" />
        </div>
        {/* The wall: compose, then what is happening around you — with the
            assistant's one offer as its lead on the For you view (docs §173). */}
        <div className="order-6 min-w-0 space-y-6 xl:col-span-1 xl:col-start-1 xl:row-start-2">
          <FeedPostComposer onPost={publish} />
          <HomeFeedSection
            people={people}
            shownAbove={shownAbove}
            connectionOf={connectionOf}
            myId={myId}
            myPosts={composed}
            lead={<HomeAssistantSuggestion people={people} shownAbove={shownAbove} connectionOf={connectionOf} />}
          />
        </div>
      </div>
    </AppShell>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={null}>
      <Home />
    </Suspense>
  );
}
