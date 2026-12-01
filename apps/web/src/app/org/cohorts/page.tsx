'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import {
  Search,
  Plus,
  MoreVertical,
  Award,
  Edit,
  Trash2,
  CheckCircle2,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { OrgReadFailed } from '@/components/org/OrgReadFailed';
import { useQuery } from '@tanstack/react-query';
import { useCurrentOrg } from '@/hooks/useCurrentOrg';
import { getOrgCohorts, type CohortItem } from '@/lib/api';
import { demoCohortItems } from '@/lib/demo/org-api';
import { useHydrated } from '@/components/common/RelativeTime';
import { UnavailableMenuItem } from '@/components/common/UnavailableMenuItem';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { WithDisabledReason } from '@/components/common/UnavailableButton';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyOrgCohorts, namedChoice, namedFilters, namedQuery } from '@/components/common/EmptyStates';
import { CardHead } from '@/components/common/CardAnatomy';
import { CoverImage } from '@/components/common/CoverImage';
import { openFirst } from '@/lib/program-order';
import { demoCover } from '@/lib/demo/photos';
import { FactLine } from '@/components/common/FactLine';
import { cn } from '@/lib/utils';
import { STATUS, type StatusTone } from '@/lib/semantic-colors';
import { qk } from '@/lib/query-keys';
import { useDemoData } from '@/contexts/DemoDataContext';
import { BilingualText } from '@/components/common/BilingualText';
import { bilingualAria } from '@/lib/i18n/format';
import { StatusText } from '@/components/common/StatusText';
import { choiceControl, rowOptions, usePageControls, usePageList } from '@/lib/page-controls';
import { useRouter } from 'next/navigation';
import { formatDate } from '@/lib/i18n/format';
import { useDateFormat } from '@/lib/i18n/useDateFormat';
import { useBilingualString } from '@/lib/i18n/LanguagePreferenceContext';
import { demoMark } from '@/lib/demo/photos';
import { PageFacts } from '@/components/common/PageFacts';
import { SampleDataNotice } from '@/components/common/SampleDataNotice';
import { Skeleton } from '@/components/ui/skeleton';
import { ASK } from '@/lib/page-questions';
import { elWord } from '@/lib/rows-el';

/**
 * The page's own row from the API row.
 *
 * `/api/org/:slug/cohorts` has existed all along; this page never called it.
 * Three fields the card shows have no source yet and say so rather than being
 * filled with a plausible number: progress, average readiness and mentor
 * coverage are all facts about the startups in a cohort, and the cohort
 * endpoint returns membership counts, not their state.
 */
/** "7 Sept 2026": the card printed the raw ISO timestamps. */
function shortDay(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : formatDate(d, 'en', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function toPageCohort(item: CohortItem): Cohort {
  const now = Date.now();
  const start = item.startDate ? new Date(item.startDate).getTime() : null;
  const end = item.endDate ? new Date(item.endDate).getTime() : null;
  return {
    id: item.id,
    name: item.name,
    program: item.description ?? '\u2014',
    // A cohort that has not started is recruiting whatever its flag says: the
    // spring bootcamp, inactive until January, read as "completed".
    status: start != null && start > now ? 'recruiting' : !item.isActive || (end != null && end < now) ? 'completed' : 'active',
    startups: item._count?.members ?? 0,
    mentors: null,
    startDate: shortDay(item.startDate),
    endDate: shortDay(item.endDate),
    startIso: item.startDate ?? null,
    endIso: item.endDate ?? null,
    // Elapsed share of the cohort's own window — a fact its dates support.
    progress:
      start != null && end != null && end > start
        ? Math.max(0, Math.min(100, Math.round(((now - start) / (end - start)) * 100)))
        : 0,
    coverImageUrl: item.imageUrl ?? null,
  };
}

type Cohort = {
  id: string;
  name: string;
  program: string;
  status: 'recruiting' | 'active' | 'completed';
  startups: number;
  /** Null for a live cohort: the endpoint counts members, not their roles. */
  mentors: number | null;
  startDate: string;
  endDate: string;
  /** For the card, in the reader's language: «13 Νοε 2026», as the programmes write it. */
  startIso: string | null;
  endIso: string | null;
  progress: number;
  avgReadiness?: number;
  mentorCoverage?: number; // % of startups with assigned mentor
  /** The cohort's picture; a sample cohort gets the demo's. */
  coverImageUrl?: string | null;
};

const COHORT_STATUS_TONE: Record<Cohort['status'], StatusTone> = {
  recruiting: 'info',
  active: 'success',
  completed: 'neutral',
};

const COHORT_DATE: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' };

function CohortCard({ cohort, sample = false }: { cohort: Cohort; sample?: boolean }) {
  const statusColors = STATUS[COHORT_STATUS_TONE[cohort.status]];
  const fmtDate = useDateFormat();
  // The Programs card: the cohort's rounded square, its name over the
  // programme, the state and the menu at the right; the facts and the
  // progress bars start on the mark's edge.
  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button aria-label={bilingualAria(`More options for ${cohort.name}`, `Περισσότερες επιλογές: ${cohort.name}`)} variant="ghost" size="icon">
          <MoreVertical className="icon-sm" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {/* "View Details" went: the cohort's name opens the same page
            (docs §96). Neither of these had a handler. Cohort writes exist only on the
            platform-admin routes (PATCH/DELETE /admin/cohorts/:id), so
            an organisation cannot make them from here yet. */}
        <UnavailableMenuItem
          icon={<Edit className="mr-2 mt-0.5 icon-sm" aria-hidden="true" />}
          en="Edit Cohort"
          el="Επεξεργασία κύκλου"
          reasonEn="Cohorts are edited by platform administrators for now."
          reasonEl="Οι κύκλοι επεξεργάζονται προς το παρόν από διαχειριστές της πλατφόρμας."
        />
        <UnavailableMenuItem
          className="text-destructive-accessible"
          icon={<Trash2 className="mr-2 mt-0.5 icon-sm" aria-hidden="true" />}
          en="Archive"
          el="Αρχειοθέτηση"
          reasonEn="Cohorts are archived by platform administrators for now."
          reasonEl="Οι κύκλοι αρχειοθετούνται προς το παρόν από διαχειριστές της πλατφόρμας."
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <Card className="transition-all hover:border-primary/30">
      {/* The cover on the running cohort only (docs §115): the one the page is for. */}
      <CoverImage src={cohort.status === 'active' ? cohort.coverImageUrl ?? (sample ? demoCover(cohort.id, 960, 320, [cohort.name, cohort.program]) : null) : null} className="rounded-t-[inherit] sm:max-h-40" />
      <CardContent className="space-y-3">
        <CardHead
          mark={(
            <Avatar className="h-10 w-10 rounded-xl">
              <AvatarImage src={demoMark(cohort.name, [cohort.program])} alt="" className="rounded-xl" />
              {/* Stands in for the programme's logo: an avatar, not decoration. */}
              <AvatarFallback data-keep-icon className="rounded-xl bg-primary/10 text-primary-accessible">
                <Award className="icon-md" aria-hidden="true" />
              </AvatarFallback>
            </Avatar>
          )}
          title={(
            <Link href={`/org/cohorts/${cohort.id}`} className="transition-colors hover:text-primary-accessible">
              {cohort.name}
            </Link>
          )}
          // The state under the name; the description below at the card's
          // width - beside the state and the menu it ran eight lines in a
          // column a third of the card wide (§171).
          subtitle={(
            <Badge variant="outline" className={cn('text-xs border', statusColors.chip)}>
              <StatusText value={cohort.status} />
            </Badge>
          )}
          asideStays
          aside={menu}
        />
        {cohort.program && cohort.program !== '\u2014' ? (
          <p className="card-body line-clamp-3 text-muted-foreground first-letter:uppercase">{cohort.program}</p>
        ) : null}
        <FactLine
          items={[
            cohort.mentors == null
              ? <BilingualText key="members" en={`${cohort.startups} members`} el={`${cohort.startups} μέλη`} compact />
              : <BilingualText key="startups" en={`${cohort.startups} startups`} el={`${cohort.startups} startups`} compact />,
            cohort.mentors != null
              ? <BilingualText key="mentors" en={`${cohort.mentors} mentors`} el={`${cohort.mentors} μέντορες`} compact />
              : null,
            <span key="dates" className="tabular-nums">{fmtDate(cohort.startIso, COHORT_DATE)} – {fmtDate(cohort.endIso, COHORT_DATE)}</span>,
          ]}
        />
        {cohort.status !== 'recruiting' && (
          <div className="space-y-2">
            <div>
              <div className="mb-1 flex items-center justify-between gap-3 text-xs">
                <span className="text-muted-foreground"><BilingualText en="Program Progress" el="Πρόοδος προγράμματος" compact /></span>
                <span className="font-medium tabular-nums">{cohort.progress}%</span>
              </div>
              <Progress value={cohort.progress} className="h-1.5" />
            </div>
            {cohort.avgReadiness != null && (
              <div>
                <div className="mb-1 flex items-center justify-between gap-3 text-xs">
                  <span className="text-muted-foreground"><BilingualText en="Avg Readiness" el="Μέση ετοιμότητα" compact /></span>
                  <span className="font-medium tabular-nums">{cohort.avgReadiness}%</span>
                </div>
                <Progress value={cohort.avgReadiness} className="h-1.5" />
              </div>
            )}
            {cohort.mentorCoverage != null && (
              <p className={cn('flex items-center gap-1 text-xs', cohort.mentorCoverage >= 80 ? STATUS.success.icon : STATUS.warning.icon)}>
                <CheckCircle2 className="icon-sm" aria-hidden="true" />
                <BilingualText en={`${cohort.mentorCoverage}% mentor coverage`} el={`${cohort.mentorCoverage}% κάλυψη με μέντορα`} compact />
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** Shown to an organisation that has not created a cohort yet. */

export default function OrgCohortsPage() {
  const sayOne = useBilingualString();
  // Illustrative rows are for the showcase; a real account with nothing
  // to list sees the page's empty state, not invented people and records.
  const { showDemoData } = useDemoData();
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  /*
   * The organisation's own cohorts. The seed below is what an organisation
   * with none yet sees, so the screen still teaches its shape instead of
   * opening empty — a real cohort always wins.
   */
  const { slug, isLoading: orgLoading, failed: orgFailed, refetch: refetchOrg, isFetching: orgFetching } = useCurrentOrg();
  const { data, isLoading, isError: mainError, refetch: refetchMain, isFetching: mainFetching } = useQuery({
    queryKey: qk('org', 'cohorts', slug),
    queryFn: () => getOrgCohorts(slug!, { limit: 50 }),
    enabled: Boolean(slug),
    staleTime: 60_000,
    retry: 0,
  });

  const live = useMemo(() => (data?.cohorts ?? []).map(toPageCohort), [data]);
  // Samples are the demo organisation's cohorts - the ones the preview API
  // serves and /org/cohorts/[id] opens - stamped after mount because their
  // dates and progress count from today.
  const hydrated = useHydrated();
  const samples = useMemo(
    () => (hydrated && showDemoData ? demoCohortItems(Date.now()).map(toPageCohort) : []),
    [hydrated, showDemoData],
  );
  const cohorts: Cohort[] = live.length > 0 ? live : isLoading || orgLoading || !showDemoData ? [] : samples;
  const isSample = live.length === 0 && cohorts.length > 0;
  const reading = orgLoading || isLoading;
  const filtersOn = !!search || statusFilter !== 'all';


  // These were memoised with no dependencies, so they kept the counts of the
  // first render (the loading state) for as long as the page was open.
  const totalStartups = cohorts.reduce((s, c) => s + c.startups, 0);
  const totalMentors = cohorts.some((c) => c.mentors == null) ? null : cohorts.reduce((s, c) => s + (c.mentors ?? 0), 0);

  const filteredCohorts = cohorts.filter((c) => {
    const matchesSearch =
      !search ||
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.program.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'all' || c.status === statusFilter;
    return matchesSearch && matchesStatus;
  }).sort(openFirst);

  // Offered to the assistant: the status filter, opening a cohort, and the
  // cohorts on screen. Editing and archiving stay with platform admins (the
  // row menu says so), so there is no write to offer here.
  usePageControls([
    choiceControl('status_filter', 'Cohort status', 'Κατάσταση κύκλου', [
      { value: 'all', en: 'All statuses', el: 'Όλες οι καταστάσεις' },
      { value: 'recruiting', en: 'Recruiting', el: 'Δέχεται αιτήσεις' },
      { value: 'active', en: 'Active', el: 'Ενεργοί' },
      { value: 'completed', en: 'Completed', el: 'Ολοκληρωμένοι' },
    ], statusFilter, setStatusFilter),
    {
      id: 'open_cohort',
      labelEn: 'Open a cohort',
      labelEl: 'Άνοιγμα κύκλου',
      writes: false,
      options: rowOptions(filteredCohorts, (c) => c.id, (c) => c.name),
      // A sample cohort opens the same sample on its own page.
      unavailableEn: filteredCohorts.length === 0 ? 'No cohort is listed.' : undefined,
      unavailableEl: filteredCohorts.length === 0 ? 'Δεν εμφανίζεται κανένας κύκλος.' : undefined,
      run: (id) => { if (id) router.push(`/org/cohorts/${id}`); },
    },
    {
      id: 'clear_filters',
      labelEn: 'Clear the cohort filters',
      labelEl: 'Καθαρισμός φίλτρων κύκλων',
      writes: false,
      unavailableEn: statusFilter === 'all' && !search ? 'No filter is set.' : undefined,
      unavailableEl: statusFilter === 'all' && !search ? 'Δεν υπάρχει φίλτρο.' : undefined,
      run: () => { setStatusFilter('all'); setSearch(''); },
    },
  ]);
  usePageList([
    {
      id: 'cohorts',
      labelEn: 'Cohorts',
      labelEl: 'Κύκλοι',
      rows: reading ? undefined : filteredCohorts.map((c) =>
        `${c.name} · ${c.program} · ${c.status} · ${c.startups} ${c.mentors == null ? 'members' : 'startups'} · ${c.startDate} – ${c.endDate} · ${c.progress}%`,
      ),
      rowsEl: reading ? undefined : filteredCohorts.map((c) =>
        `${c.name} · ${c.program} · ${elWord(c.status)} · ${c.startups} ${c.mentors == null ? 'μέλη' : 'startups'} · ${c.startDate} – ${c.endDate} · ${c.progress}%`,
      ),
      total: cohorts.length,
      sample: live.length === 0 && cohorts.length > 0,
    },
  ]);

  // Unread, the page drew its tiles as 0 and its empty state, as if the
  // organisation had nothing in it (docs §96).
  if (orgFailed || (mainError && !data)) {
    return (
      <AppShell showHelp>
        <OrgReadFailed en={orgFailed ? undefined : 'Your cohorts could not be read just now.'} el={orgFailed ? undefined : 'Οι κύκλοι σας δεν διαβάστηκαν αυτή τη στιγμή.'} busy={orgFetching || mainFetching} onRetry={() => { refetchOrg(); void refetchMain(); }} />
      </AppShell>
    );
  }

  return (
    <AppShell showHelp
      title="Cohorts"
      description="Manage program cohorts and participants"
      descriptionEl="Διαχειριστείτε τους κύκλους και τους συμμετέχοντες των προγραμμάτων"
      actions={
        // Had no handler; cohorts are created on the platform-admin route.
        <WithDisabledReason reasonEn="Cohorts are created by platform administrators for now" reasonEl="Τους κύκλους δημιουργούν προς το παρόν οι διαχειριστές της πλατφόρμας">
          <Button className="gap-1.5" disabled>
            <Plus className="icon-sm" aria-hidden="true" /> <BilingualText en="Create Cohort" el="Νέος κύκλος" compact />
          </Button>
        </WithDisabledReason>
      }
    >
      <div className="space-y-6">
        {isSample && (
          <SampleDataNotice
            surface="Cohorts"
            detail="Your organisation has no cohort yet, so these are the demo organisation's cohorts, shown because sample data is on."
            askAiPrompt={ASK.orgCohortsSample}
          />
        )}

        {/* Search, status and the figures show over cohorts that were read;
            with none they read "0 cohorts · 0 active" above the empty state. */}
        {(cohorts.length > 0 || filtersOn) && (<>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 icon-sm text-muted-foreground" aria-hidden="true" />
            <Input
              aria-label={bilingualAria('Search cohorts', 'Αναζήτηση κύκλων')}
              placeholder={sayOne('Search cohorts…', 'Αναζήτηση κύκλων…')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger aria-label={bilingualAria('Status', 'Κατάσταση')} className="w-full sm:w-auto sm:min-w-[150px]">
              <SelectValue placeholder={sayOne('Status', 'Κατάσταση')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all"><BilingualText en="All statuses" el="Όλες οι καταστάσεις" compact /></SelectItem>
              <SelectItem value="recruiting"><BilingualText en="Recruiting" el="Δέχεται αιτήσεις" compact /></SelectItem>
              <SelectItem value="active"><BilingualText en="Active" el="Ενεργοί" compact /></SelectItem>
              <SelectItem value="completed"><BilingualText en="Completed" el="Ολοκληρωμένοι" compact /></SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* The figures, one line before the list (docs §64.5, PageFacts): four tiles stood between the header and the first row */}
        <PageFacts
          labelEn="Cohorts in figures"
          labelEl="Οι κύκλοι σε αριθμούς"
          facts={[
            { id: 'cohorts', value: cohorts.length, en: cohorts.length === 1 ? 'cohort' : 'cohorts', el: cohorts.length === 1 ? 'κύκλος' : 'κύκλοι' },
            { id: 'active', value: cohorts.filter((c) => c.status === 'active').length, en: 'active', el: 'ενεργοί' },
            totalMentors == null ? { id: 'startups', value: totalStartups, en: 'cohort memberships', el: 'συμμετοχές σε κύκλους' } : { id: 'startups', value: totalStartups, en: 'startups', el: 'startups' },
            // The cohort list counts members, not mentors: the "— mentors"
            // fact had nothing behind it for a live organisation.
            ...(totalMentors == null ? [] : [{ id: 'mentors', value: totalMentors, en: 'mentors', el: 'μέντορες' }]),
          ]}
        />
        </>)}

        {/* Cohorts List */}
        <div className="card-grid">
          {filteredCohorts.map((cohort) => (
            <CohortCard key={cohort.id} cohort={cohort} sample={isSample} />
          ))}
          {reading && cohorts.length === 0 && [0, 1].map((i) => <Skeleton key={i} className="col-span-full h-32" />)}
          {!reading && filteredCohorts.length === 0 && (
            <EmptyOrgCohorts className="col-span-full"
              filtersActive={!!search || statusFilter !== 'all'}
              onClearFilters={() => { setSearch(''); setStatusFilter('all'); }}
              active={namedFilters(namedQuery(search), namedChoice(statusFilter, 'all', {
                recruiting: { en: 'Recruiting', el: 'Δέχεται αιτήσεις' },
                active: { en: 'Active', el: 'Ενεργοί' },
                completed: { en: 'Completed', el: 'Ολοκληρωμένοι' },
              }))}
            />
          )}
        </div>
      </div>
    </AppShell>
  );
}
