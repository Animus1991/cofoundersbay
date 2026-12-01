'use client';

import { choiceControl, rowOptions, usePageControls, usePageList } from '@/lib/page-controls';
import { useEffect, useState, useMemo } from 'react';
import { EVENT_WINDOWS, eventWindowRange, readEventQuery, type EventQueryFilter, type EventWindow } from '@cofounderbay/shared';
import { Badge } from '@/components/ui/badge';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Calendar, Grid, List, MapPin, Plus, Search, Video, CheckCircle2, Layers, X, GraduationCap, MessageCircle } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { SectionSticker } from '@/components/dashboard/SectionSticker';
import type { PageRailSection } from '@/components/layout/PageRail';
import { RailAction, RailOptions, RailStats } from '@/components/layout/RailParts';
import { usePageRail } from '@/components/layout/PageRailContext';
import { bilingualInline } from '@/lib/i18n/format';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EventCard, EventCardSkeleton, type EventData } from '@/components/events/EventCard';
import { EmptyState } from '@/components/common/EmptyState';
import { AnimatedList } from '@/components/common/AnimatedList';
import { useToast } from '@/components/ui/toast';
import { listEvents, rsvpEvent, type EventItem } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useIsAuthenticated } from '@/hooks/useIsAuthenticated';
import { BilingualText } from '@/components/common/BilingualText';
import { qk } from '@/lib/query-keys';
import { useBilingualString } from '@/lib/i18n/LanguagePreferenceContext';
import { ASK } from '@/lib/page-questions';
import { elWord } from '@/lib/rows-el';

type ViewMode = 'grid' | 'list';
type EventFilter = 'all' | 'online' | 'in-person' | 'hybrid';

const FORMAT_OPTIONS = [
  { value: 'all', en: 'Any format', el: 'Οποιαδήποτε μορφή', icon: Layers },
  { value: 'online', en: 'Online', el: 'Διαδικτυακές', icon: Video },
  { value: 'in-person', en: 'In-person', el: 'Δια ζώσης', icon: MapPin },
  { value: 'hybrid', en: 'Hybrid', el: 'Υβριδικές', icon: Calendar },
] as const satisfies ReadonlyArray<{ value: EventFilter; en: string; el: string; icon: unknown }>;

/**
 * What kind of event: the API's `eventType`. Filtered on the loaded list (at
 * most 48), with how many of each the list holds, as the AI Studio
 * prototype's categories show theirs (docs §62.5 #7).
 */
type EventKind = 'all' | EventItem['eventType'];
const KIND_OPTIONS: ReadonlyArray<{ value: EventKind; en: string; el: string }> = [
  { value: 'all', en: 'Any kind', el: 'Οποιοδήποτε είδος' },
  { value: 'meetup', en: 'Meetups', el: 'Συναντήσεις' },
  { value: 'workshop', en: 'Workshops', el: 'Εργαστήρια' },
  { value: 'webinar', en: 'Webinars', el: 'Διαδικτυακά σεμινάρια' },
  { value: 'networking', en: 'Networking', el: 'Δικτύωση' },
  { value: 'demo_day', en: 'Demo days', el: 'Demo days' },
  { value: 'other', en: 'Other', el: 'Άλλα' },
];

/** When an event starts (docs §142): any time, or one of the shared windows. */
type EventWhen = 'any' | EventWindow;
const WHEN_OPTIONS: ReadonlyArray<{ value: EventWhen; en: string; el: string }> = [
  { value: 'any', en: 'Any time', el: 'Οποτεδήποτε' },
  ...EVENT_WINDOWS,
];

function toEventData(item: EventItem): EventData {
  return {
    id: item.id,
    title: item.title,
    description: item.description,
    type: item.mode,
    startDate: new Date(item.startAt),
    endDate: new Date(item.endAt),
    location: item.location ?? undefined,
    meetingUrl: item.meetingUrl ?? undefined,
    coverImage: item.coverImageUrl ?? undefined,
    hostName: item.host.displayName,
    hostAvatar: item.host?.avatarUrl ?? undefined,
    hostRole: item.host.role,
    attendeesCount: item.attendeesCount,
    maxAttendees: item.capacity ?? undefined,
    isRsvped: item.viewerRsvp === 'going' || item.viewerRsvp === 'interested',
    tags: [item.eventType.replaceAll('_', ' ')],
  };
}

/**
 * Cards at least 24rem wide, as many as fit: three in the full column, two
 * beside a pinned page rail. The fixed lg:grid-cols-3 kept three 275px cards
 * beside the rail, cutting titles and places to an ellipsis (docs §70).
 */
const EVENT_GRID = 'grid-cols-[repeat(auto-fill,minmax(min(100%,24rem),1fr))]';

export default function EventsPage() {
  const sayOne = useBilingualString();
  const router = useRouter();
  const { success, error: showError } = useToast();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'upcoming' | 'my-events' | 'past'>('upcoming');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [filter, setFilter] = useState<EventFilter>('all');
  const [kind, setKind] = useState<EventKind>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [when, setWhen] = useState<EventWhen>('any');
  // Plain words in the search field (docs §142): Enter reads "online
  // workshops this week" into the three filters; the strip says what it read
  // and puts the words back as typed on request.
  const [readAs, setReadAs] = useState<{ filters: EventQueryFilter[]; typed: string } | null>(null);
  const [preview, setPreview] = useState<EventQueryFilter[]>([]);
  useEffect(() => {
    const timer = setTimeout(() => setPreview(searchQuery.trim() ? readEventQuery(searchQuery).understood : []), 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);
  const readSearch = () => {
    const read = readEventQuery(searchQuery);
    if (read.understood.length === 0) return;
    // A new sentence replaces what the last one read; a filter picked by
    // hand in the panel stays.
    const before = new Set(readAs?.filters.map((f) => f.kind) ?? []);
    if (read.format) setFilter(read.format);
    else if (before.has('format')) setFilter('all');
    if (read.type) setKind(read.type as EventKind);
    else if (before.has('kind')) setKind('all');
    if (read.when) {
      setWhen(read.when);
      if (activeTab === 'past') setActiveTab('upcoming');
    } else if (before.has('when')) setWhen('any');
    setReadAs({ filters: read.understood, typed: searchQuery });
    setSearchQuery(read.rest);
    setPreview([]);
  };
  const searchAsTyped = () => {
    if (!readAs) return;
    for (const f of readAs.filters) {
      if (f.kind === 'format') setFilter('all');
      if (f.kind === 'kind') setKind('all');
      if (f.kind === 'when') setWhen('any');
    }
    setSearchQuery(readAs.typed);
    setReadAs(null);
  };
  const { openRailSection } = usePageRail();
  // Offered to the assistant: the tab, the format filter and the layout,
  // through the same setters. RSVPs and creating events are capabilities of
  // their own (rsvp_event, create_event).
  usePageControls([
    choiceControl('tab', 'Events tab', 'Καρτέλα εκδηλώσεων', [
      { value: 'upcoming', en: 'Upcoming', el: 'Επερχόμενες' },
      { value: 'my-events', en: 'My Events', el: 'Οι εκδηλώσεις μου' },
      { value: 'past', en: 'Past', el: 'Παρελθούσες' },
    ], activeTab, (v) => setActiveTab(v as typeof activeTab)),
    choiceControl('format', 'Event format filter', 'Φίλτρο μορφής εκδήλωσης',
      FORMAT_OPTIONS.map(({ value, en, el }) => ({ value, en, el })), filter, (v) => setFilter(v as EventFilter)),
    choiceControl('kind', 'Event kind filter', 'Φίλτρο είδους εκδήλωσης',
      KIND_OPTIONS.map(({ value, en, el }) => ({ value, en, el })), kind, (v) => setKind(v as EventKind)),
    choiceControl('when', 'Event time filter', 'Φίλτρο χρόνου εκδήλωσης',
      WHEN_OPTIONS.map(({ value, en, el }) => ({ value, en, el })), when, (v) => setWhen(v as EventWhen)),
    choiceControl('view', 'Events layout', 'Διάταξη εκδηλώσεων', [
      { value: 'grid', en: 'Grid', el: 'Πλέγμα' },
      { value: 'list', en: 'List', el: 'Λίστα' },
    ], viewMode, (v) => setViewMode(v as ViewMode)),
  ]);

  const hasToken = useIsAuthenticated();

  const scope = activeTab === 'my-events' ? 'mine' : activeTab === 'past' ? 'past' : 'upcoming';

  const { data: eventsResult, isLoading: loading, isError, refetch } = useQuery({
    queryKey: qk('events', scope, searchQuery, filter),
    queryFn: () =>
      listEvents({
        scope,
        q: searchQuery.trim() || undefined,
        mode: filter === 'all' ? undefined : filter,
        limit: 48,
      }),
    enabled: scope !== 'mine' || hasToken,
    staleTime: 60_000,
    retry: 1,
  });

  const eventsRaw = useMemo(() => eventsResult?.events ?? [], [eventsResult]);
  // How many of each kind the loaded list holds; a kind with none is not offered.
  const kindCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of eventsRaw) counts.set(e.eventType, (counts.get(e.eventType) ?? 0) + 1);
    return counts;
  }, [eventsRaw]);
  const kindOptions = KIND_OPTIONS
    .filter((o) => o.value === 'all' || o.value === kind || (kindCounts.get(o.value) ?? 0) > 0)
    .map((o) => ({ ...o, count: o.value === 'all' ? eventsRaw.length : kindCounts.get(o.value) ?? 0 }));
  const [now] = useState(() => new Date());
  const events = useMemo(() => {
    const span = when === 'any' ? null : eventWindowRange(when, now);
    return eventsRaw
      .filter((e) => kind === 'all' || e.eventType === kind)
      .filter((e) => {
        if (!span) return true;
        const start = new Date(e.startAt);
        return start >= span.from && start < span.to;
      })
      .map(toEventData);
  }, [eventsRaw, kind, when, now]);
  const filtersOn = (filter !== 'all' ? 1 : 0) + (kind !== 'all' ? 1 : 0) + (when !== 'any' ? 1 : 0);
  const clearFilters = () => { setFilter('all'); setKind('all'); setWhen('any'); setReadAs(null); };
  const featured = viewMode === 'grid' ? events[0] : null;
  const rest = viewMode === 'grid' ? events.slice(1) : events;

  const handleRsvp = async (event: EventItem): Promise<void> => {
    try {
      const nextStatus = event.viewerRsvp === 'going' ? 'not_going' : 'going';
      await rsvpEvent(event.id, nextStatus);
      queryClient.setQueryData(
        qk('events', scope, searchQuery, filter),
        (old: { events: EventItem[] } | undefined) => {
          if (!old) return old;
          return {
            ...old,
            events: old.events.map((item) =>
              item.id === event.id
                ? {
                    ...item,
                    viewerRsvp: nextStatus,
                    attendeesCount:
                      item.attendeesCount + (nextStatus === 'going' ? 1 : item.viewerRsvp === 'going' ? -1 : 0),
                  }
                : item,
            ),
          };
        },
      );
      success(
        bilingualInline('RSVP updated', 'Η δήλωση ενημερώθηκε'),
        nextStatus === 'going'
          ? bilingualInline('You are going to this event', 'Θα παρευρεθείτε σε αυτή την εκδήλωση')
          : bilingualInline('RSVP removed', 'Η δήλωση αφαιρέθηκε'),
        nextStatus === 'going' ? { figure: 'mentor' } : undefined,
      );
    } catch (e) {
      showError(bilingualInline('RSVP failed', 'Η δήλωση απέτυχε'), e instanceof Error ? e.message : bilingualInline('Please try again', 'Δοκιμάστε ξανά'));
    }
  };

  const handleShare = (event: EventData) => {
    navigator.clipboard.writeText(`${window.location.origin}/events/${event.id}`);
    success(bilingualInline('Link copied', 'Ο σύνδεσμος αντιγράφηκε'), bilingualInline('Event link copied to clipboard', 'Ο σύνδεσμος της εκδήλωσης αντιγράφηκε'));
  };

  usePageList([
    {
      id: 'events',
      labelEn: 'Events',
      labelEl: 'Εκδηλώσεις',
      rows: loading ? undefined : eventsRaw.map((e) =>
        `${e.title} · ${e.startAt.slice(0, 10)} · ${e.mode}${e.location ? ` · ${e.location}` : ''} · ${e.attendeesCount} going${e.viewerRsvp === 'going' ? ' (you are going)' : ''}`,
      ),
      rowsEl: loading ? undefined : eventsRaw.map((e) =>
        `${e.title} · ${e.startAt.slice(0, 10)} · ${elWord(e.mode)}${e.location ? ` · ${e.location}` : ''} · ${e.attendeesCount} συμμετέχουν${e.viewerRsvp === 'going' ? ' (συμμετέχετε)' : ''}`,
      ),
    },
  ]);
  usePageControls([
    {
      id: 'share_event',
      labelEn: 'Copy a link to event',
      labelEl: 'Αντιγραφή συνδέσμου εκδήλωσης',
      writes: false,
      options: rowOptions(events, (e) => e.id, (e) => e.title),
      run: (v) => {
        const event = events.find((e) => e.id === v);
        if (event) handleShare(event);
      },
    },
  ]);

  /*
   * The column leads with the tabs, the search and the events. The counts
   * describe the list shown and the format filter narrows it: both are
   * auxiliary, so they live in the rail. The first card is labelled by what
   * the API's order makes it (soonest upcoming, latest past), not "featured".
   */
  const rail: PageRailSection[] = [
    {
      id: 'summary',
      glyph: 'calendar',
      labelEn: 'In this list',
      labelEl: 'Σε αυτή τη λίστα',
      content: (
        <RailStats
          items={[
            { key: 'total', label: 'Events shown', labelEl: 'Εκδηλώσεις που εμφανίζονται', value: events.length, icon: Calendar, tone: 'bg-status-accent-bg text-status-accent' },
            { key: 'online', label: 'Online', labelEl: 'Διαδικτυακές', value: events.filter((e) => e.type === 'online').length, icon: Video, tone: 'bg-status-success-bg text-status-success' },
            { key: 'in-person', label: 'In-person', labelEl: 'Δια ζώσης', value: events.filter((e) => e.type === 'in-person').length, icon: MapPin, tone: 'bg-status-info-bg text-status-info' },
            { key: 'going', label: "You're going or interested", labelEl: 'Θα πάτε ή σας ενδιαφέρει', value: events.filter((e) => e.isRsvped).length, icon: CheckCircle2, tone: 'bg-status-warning-bg text-status-warning' },
          ]}
        />
      ),
    },
    {
      id: 'filters',
      glyph: 'sliders',
      labelEn: 'Filters',
      labelEl: 'Φίλτρα',
      badge: filtersOn || null,
      content: (
        <div className="space-y-4">
          <RailOptions title="Format" titleEl="Μορφή" options={FORMAT_OPTIONS} value={filter} onChange={setFilter} />
          {kindOptions.length > 2 || kind !== 'all' ? (
            <RailOptions title="Kind" titleEl="Είδος" options={kindOptions} value={kind} onChange={setKind} />
          ) : null}
          <RailOptions title="When" titleEl="Πότε" options={WHEN_OPTIONS} value={when} onChange={setWhen} />
          {filtersOn > 0 && (
            <RailAction icon={X} en="Clear filters" el="Καθαρισμός φίλτρων" onClick={clearFilters} />
          )}
        </div>
      ),
    },
    {
      id: 'related',
      glyph: 'flag',
      labelEn: 'Linked pages',
      labelEl: 'Συνδεδεμένες σελίδες',
      content: (
        <div className="space-y-1">
          <RailAction icon={Calendar} en="Open calendar" el="Άνοιγμα ημερολογίου" onClick={() => router.push('/calendar')} />
          <RailAction icon={GraduationCap} en="Open mentoring" el="Άνοιγμα καταλόγου μεντόρων" onClick={() => router.push('/mentoring')} />
          <RailAction icon={MessageCircle} en="Open messages" el="Άνοιγμα μηνυμάτων" onClick={() => router.push('/messages')} />
        </div>
      ),
    },
  ];
  const firstLabel = activeTab === 'past'
    ? { en: 'Most recent', el: 'Πιο πρόσφατη' }
    : activeTab === 'my-events'
      ? { en: 'First on your list', el: 'Πρώτη στη λίστα σας' }
      : { en: 'Next up', el: 'Επόμενη' };

  return (
    <AppShell
      rail={rail}
      showHelp
      titleSticker={{ glyph: 'calendar' }}
      askAi={ASK.events}
      actions={
        <Button className="gap-2" asChild>
          <Link href="/events/create">
            <Plus className="icon-sm" />
            <BilingualText en="Create Event" el="Δημιουργία εκδήλωσης" />
          </Link>
        </Button>
      }
    >
      <div className="space-y-6 pb-10">
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as typeof activeTab)}>
        {/* One row: the tabs, the search, the view (docs §64). The search
            had a full-width row of its own between the tabs and the first
            event; the AI Studio prototype keeps the list right under its
            tabs. On a phone the row wraps: tabs, then search and view. */}
        <div className="flex flex-wrap items-center gap-3">
          {/* min-w-0 so the tab list's own overflow-x-auto can bound it; without
              it the list sat at min-content and the last trigger sat 8px past
              the viewport at 640px. */}
          <TabsList className="min-w-0">
            <TabsTrigger value="upcoming" className="gap-2">
              <Calendar className="icon-sm" />
              <BilingualText en="Upcoming" el="Επερχόμενες" compact />
            </TabsTrigger>
            <TabsTrigger value="my-events" className="gap-2">
              <BilingualText en="My Events" el="Οι εκδηλώσεις μου" compact />
            </TabsTrigger>
            <TabsTrigger value="past" className="gap-2">
              <BilingualText en="Past" el="Παρελθούσες" compact />
            </TabsTrigger>
          </TabsList>

          <form
            role="search"
            className="relative min-w-[12rem] flex-1 sm:ml-auto sm:max-w-sm"
            onSubmit={(e) => { e.preventDefault(); readSearch(); }}
          >
            <Search className="absolute left-3 top-1/2 icon-sm -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              placeholder={sayOne('e.g. online this week', 'π.χ. διαδικτυακά αυτή την εβδομάδα')}
              aria-label={bilingualInline('Search events', 'Αναζήτηση εκδηλώσεων')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
              data-testid="events-search"
            />
          </form>
          <div data-segmented="" className="flex items-center gap-1 rounded-lg bg-muted/70 p-1">
            <Button aria-label={bilingualInline('Grid view', 'Προβολή πλέγματος')} aria-pressed={viewMode === 'grid'}
              variant="ghost"
              size="icon"
              className={cn('h-8 w-8', viewMode === 'grid' ? 'bg-background text-foreground hover:bg-background' : 'text-muted-foreground')}
              onClick={() => setViewMode('grid')}
            >
              <Grid className="icon-sm" aria-hidden="true" />
            </Button>
            <Button aria-label={bilingualInline('List view', 'Προβολή λίστας')} aria-pressed={viewMode === 'list'}
              variant="ghost"
              size="icon"
              className={cn('h-8 w-8', viewMode === 'list' ? 'bg-background text-foreground hover:bg-background' : 'text-muted-foreground')}
              onClick={() => setViewMode('list')}
            >
              <List className="icon-sm" aria-hidden="true" />
            </Button>
          </div>
        </div>

        {preview.length > 0 && !readAs ? (
          <p className="mt-2 text-xs text-muted-foreground" aria-live="polite" data-testid="events-read-preview">
            <BilingualText
              en={`Press Enter to read as filters: ${preview.map((f) => f.en).join(' · ')}`}
              el={`Πατήστε Enter για ανάγνωση ως φίλτρα: ${preview.map((f) => f.el).join(' · ')}`}
              wrap
            />
          </p>
        ) : null}
        {/* What Enter read out of the words typed, and the way back to them. */}
        {readAs ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-primary-muted bg-primary-subtle px-3 py-2" role="status" data-testid="events-read-as">
            <span className="text-sm text-muted-foreground">
              <BilingualText en="Read as filters:" el="Διαβάστηκε ως φίλτρα:" compact />
            </span>
            {readAs.filters.map((f) => (
              <Badge key={`${f.kind}-${f.value}`} variant="secondary">
                <BilingualText en={f.en} el={f.el} compact />
              </Badge>
            ))}
            <Button variant="ghost" size="sm" className="ml-auto" onClick={searchAsTyped}>
              <BilingualText en="Search the words as typed" el="Αναζήτηση όπως γράφτηκε" compact />
            </Button>
          </div>
        ) : null}

        {(['upcoming', 'my-events', 'past'] as const).map((tab) => (
          <TabsContent key={tab} value={tab} className="mt-5">
            {isError ? (
              <div role="alert">
                <EmptyState
                  illustration="default"
                  size="sm"
                  title={<BilingualText en="Events could not be loaded." el="Δεν ήταν δυνατή η φόρτωση των εκδηλώσεων." wrap />}
                  action={(
                    <Button variant="outline" size="sm" onClick={() => refetch()}>
                      <BilingualText en="Try again" el="Δοκιμάστε ξανά" compact />
                    </Button>
                  )}
                />
              </div>
            ) : loading ? (
              // Three columns at most: at four, each card kept ~170px beside
              // its date box and the host collided with the attendee count.
              <div className={cn('grid grid-cols-1 gap-4', viewMode === 'grid' && EVENT_GRID)}>
                {Array.from({ length: 4 }).map((_, i) => (
                  <EventCardSkeleton key={i} variant={viewMode === 'list' ? 'compact' : 'default'} />
                ))}
              </div>
            ) : events.length === 0 ? (
              <EmptyState
                title={tab === 'my-events'
                  ? <BilingualText en="No events yet" el="Δεν υπάρχουν εκδηλώσεις ακόμα" />
                  : <BilingualText en="No events found" el="Δεν βρέθηκαν εκδηλώσεις" />}
                description={
                  tab === 'my-events'
                    ? hasToken
                      ? <BilingualText en="You have not said you are going to, or interested in, any event yet." el="Δεν έχετε δηλώσει ακόμα συμμετοχή ή ενδιαφέρον για κάποια εκδήλωση." />
                      : <BilingualText en="Sign in to view your event activity." el="Συνδεθείτε για να δείτε τις εκδηλώσεις σας." />
                    : searchQuery.trim()
                      ? <BilingualText
                          en={`Nothing matched “${searchQuery.trim()}”${filtersOn ? ', with the filters in the side panel' : ''}.`}
                          el={`Τίποτα δεν ταιριάζει με «${searchQuery.trim()}»${filtersOn ? ', μαζί με τα φίλτρα στο πλευρικό πάνελ' : ''}.`}
                          wrap
                        />
                      : filtersOn
                        ? <BilingualText en="The filters in the side panel may be hiding events." el="Τα φίλτρα στο πλευρικό πάνελ ίσως κρύβουν εκδηλώσεις." />
                        : undefined
                }
                illustration="calendar"
                askAiPrompt={ASK.eventsEmpty}
                action={
                  tab === 'my-events' && !hasToken ? (
                    <Button asChild>
                      <Link href="/login"><BilingualText en="Sign in" el="Σύνδεση" compact /></Link>
                    </Button>
                  ) : filtersOn ? (
                    <Button variant="secondary" onClick={() => openRailSection('filters')}>
                      <BilingualText en="Show filters" el="Εμφάνιση φίλτρων" compact />
                    </Button>
                  ) : searchQuery ? (
                    <Button variant="secondary" onClick={() => setSearchQuery('')}>
                      <BilingualText en="Clear search" el="Καθαρισμός αναζήτησης" compact />
                    </Button>
                  ) : (
                    <Button asChild>
                      <Link href="/events/create"><BilingualText en="Create an event" el="Δημιουργία εκδήλωσης" compact /></Link>
                    </Button>
                  )
                }
              />
            ) : (
              <>
                {featured && (
                  <div className="mb-6">
                    <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-foreground">
                      <SectionSticker glyph="calendar" />
                      <BilingualText en={firstLabel.en} el={firstLabel.el} compact />
                    </h2>
                    {/* The photo hero from md; the wave-1 compact row on a
                        phone so the next card still shows under it (docs
                        §132.1). */}
                    <div className="md:hidden">
                      <EventCard
                        event={featured}
                        variant="compact"
                        onRsvp={() => {
                          const raw = eventsRaw.find((x) => x.id === featured.id);
                          if (raw) void handleRsvp(raw);
                        }}
                        onShare={() => handleShare(featured)}
                      />
                    </div>
                    <div className="hidden md:block">
                      <EventCard
                        event={featured}
                        variant="featured"
                        onRsvp={() => {
                          const raw = eventsRaw.find((x) => x.id === featured.id);
                          if (raw) void handleRsvp(raw);
                        }}
                        onShare={() => handleShare(featured)}
                      />
                    </div>
                  </div>
                )}

                <AnimatedList
                  animation="fade-in-up"
                  staggerDelay={50}
                  className={cn('grid grid-cols-1 gap-4', viewMode === 'grid' && EVENT_GRID)}
                >
                  {rest.map((event) => (
                    <EventCard
                      key={event.id}
                      event={event}
                      variant={viewMode === 'list' ? 'compact' : 'default'}
                      onRsvp={() => {
                        const raw = eventsRaw.find((x) => x.id === event.id);
                        if (raw) void handleRsvp(raw);
                      }}
                      onShare={() => handleShare(event)}
                    />
                  ))}
                </AnimatedList>
              </>
            )}
          </TabsContent>
        ))}
      </Tabs>
      {/* What a pitch practice is, then the one way to host one, as the
          AI Studio prototype's "host your own event" card reads. It was a
          link run into a sentence ("Host a pitch practice A live workshop…").
          It sits after the events, where the prototype keeps it (the foot of
          its side column): the header's Create Event is the page's primary
          action, and this is the second way in (docs §64). */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="min-w-0 text-sm text-muted-foreground">
          <span className="font-medium text-foreground">
            <BilingualText en="Pitch practice" el="Εξάσκηση παρουσίασης" compact />
          </span>
          {' · '}
          <BilingualText en="A live workshop where founders present and hear notes." el="Ένα ζωντανό εργαστήριο όπου ιδρυτές παρουσιάζουν και ακούν σημειώσεις." wrap />
        </p>
        <Button variant="outline" size="sm" className="shrink-0 self-start sm:self-auto" asChild>
          <Link href="/events/create?kind=pitch-practice">
            <BilingualText en="Host one" el="Διοργάνωση" compact />
          </Link>
        </Button>
      </div>
      </div>
    </AppShell>
  );
}
