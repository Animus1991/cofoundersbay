'use client';

import { useEffect, useMemo, useState } from 'react';
import { Search, MoreVertical, CheckCircle2, XCircle, Clock, Info } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { FailedLine } from '@/components/dashboard/SectionCard';
import { Skeleton } from '@/components/ui/skeleton';
import { OrgReadFailed } from '@/components/org/OrgReadFailed';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/components/ui/toast';
import { useCurrentOrg } from '@/hooks/useCurrentOrg';
import {
  listOrganizationPrograms,
  getProgramParticipants,
  updateProgramParticipant,
  type ProgramParticipantItem,
} from '@/lib/api';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { EmptyOrgApplications, namedChoice, namedFilters, namedQuery } from '@/components/common/EmptyStates';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { STATUS, type StatusTone } from '@/lib/semantic-colors';
import { qk } from '@/lib/query-keys';
import { choiceControl, ROW_GONE, rowOptions, settle, usePageControls, usePageList, type PageControlRunResult } from '@/lib/page-controls';
import { BilingualText } from '@/components/common/BilingualText';
import { CardHead } from '@/components/common/CardAnatomy';
import { FactLine } from '@/components/common/FactLine';
import { bilingualInline, bilingualAria } from '@/lib/i18n/format';
import { StatusText } from '@/components/common/StatusText';
import { formatDate } from '@/lib/i18n/format';
import { useDateFormat } from '@/lib/i18n/useDateFormat';
import { Counter } from '@/components/ui/counter';
import { useBilingualString } from '@/lib/i18n/LanguagePreferenceContext';
import { demoMark } from '@/lib/demo/photos';

/**
 * An application is a program participant whose status says so.
 *
 * `/api/programs/:id/participants` and its PATCH sibling have existed all
 * along. The endpoint also returned a bare array while the client declared
 * `{ participants }`, so even a page that had called it would have read
 * undefined — fixed on the API side in the same change as this.
 *
 * `applied` and `accepted` are the schema's words; the page's vocabulary is
 * wider than the schema's, so `under_review` and `shortlisted` have no
 * counterpart yet and nothing is mapped onto them.
 */
const PARTICIPANT_TO_APPLICATION: Record<string, Application['status']> = {
  applied: 'pending',
  accepted: 'accepted',
  active: 'accepted',
  completed: 'accepted',
  rejected: 'rejected',
  dropped: 'rejected',
};

/** "Founder at Taverna OS" names the startup; a participant row carries no other field for it. */
function startupOf(headline: string | null | undefined): string | null {
  const match = headline?.match(/\bat\s+(.+)$/i);
  return match ? match[1] : null;
}

/** "23 Sep 2026" from the ISO timestamp the API sends. */
function submittedOn(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : formatDate(d, 'en', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function toApplication(
  row: ProgramParticipantItem,
  programTitle: string,
  programId: string,
): Application & { programId: string } {
  const founder = row.user.profile?.displayName ?? '\u2014';
  return {
    id: row.id,
    programId,
    // The startup was the founder's name twice over ("Sofia Alexiou, by Sofia
    // Alexiou"); the headline is where a participant row names it.
    startupName: startupOf(row.user.profile?.headline) ?? row.user.profile?.displayName ?? 'Unnamed applicant',
    founderName: founder,
    founderAvatar: row.user.profile?.avatarUrl ?? undefined,
    program: programTitle,
    // A participant row has no industry or stage; `role` is "participant",
    // which was printed where the stage belongs.
    industry: '',
    stage: '',
    location: row.user.profile?.location ?? undefined,
    submittedAt: submittedOn(row.appliedAt),
    submittedIso: row.appliedAt,
    status: PARTICIPANT_TO_APPLICATION[row.status] ?? 'pending',
    score: row.score ?? undefined,
  };
}

type Application = {
  id: string;
  startupName: string;
  logoUrl?: string;
  founderName: string;
  founderAvatar?: string;
  program: string;
  industry: string;
  stage: string;
  location?: string;
  submittedAt: string;
  submittedIso?: string;
  /** The schema's three: applied (pending), accepted, rejected. */
  status: 'pending' | 'accepted' | 'rejected';
  score?: number;
  reviewedBy?: string;
};

type ApplicationStatus = Application['status'];

const APPLICATION_STATUS: Record<ApplicationStatus, { tone: StatusTone; icon: React.ElementType }> = {
  pending: { tone: 'neutral', icon: Clock },
  accepted: { tone: 'success', icon: CheckCircle2 },
  rejected: { tone: 'danger', icon: XCircle },
};

type DecideFn = (application: Application, status: 'accepted' | 'rejected') => Promise<PageControlRunResult>;

function ApplicationCard({
  onReview,
  application,
  onDecide,
}: {
  application: Application;
  /** Absent for the illustrative rows, which have nothing to write to. */
  onDecide?: DecideFn;
  /** Opens the review dialog; the row title and the menu item both use it. */
  onReview: (application: Application) => void;
}) {
  const config = APPLICATION_STATUS[application.status];
  const statusColors = STATUS[config.tone];
  const fmtDate = useDateFormat();
  const initials = application.startupName?.[0]?.toUpperCase() ?? '?';

  return (
    <Card className="transition-all hover:border-primary/30">
      <CardContent className="space-y-3">
        <CardHead
          mark={(
            <Avatar className="h-10 w-10 rounded-xl">
              <AvatarImage src={application.logoUrl ?? demoMark(application.startupName, [application.industry])} alt="" className="rounded-xl" />
              <AvatarFallback className="rounded-xl bg-primary/10 text-primary-accessible font-semibold">
                {initials}
              </AvatarFallback>
            </Avatar>
          )}
          title={(
            /* Linked to /org/applications/:id, a route that never existed. */
            <button
              type="button"
              onClick={() => onReview(application)}
              aria-label={bilingualAria(`Review ${application.startupName}`, `Αξιολόγηση: ${application.startupName}`)}
              className="tap-extend-y text-left transition-colors hover:text-primary-accessible"
            >
              {application.startupName}
            </button>
          )}
          // One text node per part, so the page translation gives the industry
          // and the place their Greek; joined into one string ("Elena · Logistics ·
          // Athens, Greece") none of them matched (as the programmes' benefits, §62).
          subtitle={[application.founderName, application.industry, application.location].some(Boolean) ? (
            <>
              {[application.founderName, application.industry, application.location].filter(Boolean).map((part, i) => (
                <span key={`${i}-${part}`}>
                  {i > 0 ? ' · ' : null}
                  <span>{part}</span>
                </span>
              ))}
            </>
          ) : undefined}
          asideStays
          aside={(
            <>
              <Badge variant="outline" className={cn('text-xs border', statusColors.chip)}>
                <StatusText value={application.status} />
              </Badge>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button aria-label={bilingualAria(`Decide on ${application.startupName}`, `Απόφαση για ${application.startupName}`)} variant="ghost" size="icon">
                    <MoreVertical className="icon-sm" aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {/* "Review Application" went: the startup's name above
                      opens the same review (docs §96). */}
                  {/*
                    * "Mark as Shortlisted" and "Schedule Interview" are gone
                    * rather than left inert: the participant status enum has
                    * no shortlisted state and there is no interview to
                    * schedule against. Accept and Reject write the two
                    * statuses that do exist.
                    */}
                  <DropdownMenuItem
                    className={STATUS.success.text}
                    disabled={!onDecide || application.status === 'accepted'}
                    onClick={() => onDecide?.(application, 'accepted')}
                  >
                    <BilingualText en="Accept" el="Αποδοχή" compact />
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="text-destructive-accessible"
                    disabled={!onDecide || application.status === 'rejected'}
                    onClick={() => onDecide?.(application, 'rejected')}
                  >
                    <BilingualText en="Reject" el="Απόρριψη" compact />
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          )}
        />

        {/* The facts, and the card's one button as the last of them (docs
            §115): the review the name also opens, where Accept and Reject are.
            On a line of its own it was a row more on every card. */}
        <FactLine
          items={[
            application.program,
            application.stage ? <StatusText key="stage" value={application.stage} /> : null,
            application.submittedIso ? <span key="sent" className="tabular-nums">{fmtDate(application.submittedIso, { day: 'numeric', month: 'short' })}</span> : application.submittedAt,
            application.score !== undefined
              ? <BilingualText key="score" en={`Score ${application.score}/100`} el={`Βαθμολογία ${application.score}/100`} compact />
              : null,
            <button
              key="review"
              type="button"
              data-application-review=""
              data-pending={application.status === 'pending' ? '' : undefined}
              aria-label={bilingualAria(`Review ${application.startupName}`, `Αξιολόγηση: ${application.startupName}`)}
              onClick={() => onReview(application)}
              className="tap-extend-y font-medium text-primary-accessible underline-offset-2 hover:underline focus-ring"
            >
              <BilingualText en="Review" el="Αξιολόγηση" compact />
            </button>,
          ]}
        />
      </CardContent>
    </Card>
  );
}


export default function OrgApplicationsPage() {
  const sayOne = useBilingualString();
  const [search, setSearch] = useState('');
  const [program, setProgram] = useState<string>('all');
  const [activeTab, setActiveTab] = useState('all');

  /*
   * Applications are participants at `applied`, across the organisation's
   * programs. One request per program because the endpoint is scoped to a
   * program — `useQueries` keeps them parallel and independently cached.
   * The illustrative rows below are what an organisation with no
   * applications sees; they carry no decision handler, because there is
   * nothing behind them to write to.
   */
  const { slug, membership, isLoading: orgLoading, failed: orgFailed, refetch: refetchOrg, isFetching: orgFetching } = useCurrentOrg();
  const organizationId = membership?.organizationId ?? null;
  const qc = useQueryClient();
  const { success, error: showError } = useToast();

  const { data: programsData, isError: mainError, refetch: refetchMain, isFetching: mainFetching } = useQuery({
    queryKey: qk('programs', 'organization', organizationId),
    queryFn: () => listOrganizationPrograms(organizationId!),
    enabled: Boolean(organizationId),
    staleTime: 60_000,
    retry: 0,
  });
  const programs = useMemo(() => programsData ?? [], [programsData]);

  const participantQueries = useQueries({
    queries: programs.map((program) => ({
      queryKey: qk('org', 'participants', program.id),
      queryFn: () => getProgramParticipants(program.id),
      staleTime: 60_000,
      retry: 0,
    })),
  });

  const live = useMemo(
    () =>
      participantQueries.flatMap((query, index) => {
        const program = programs[index];
        if (!program) return [];
        return (query.data?.participants ?? []).map((row) =>
          toApplication(row, program.title, program.id),
        );
      }),
    [participantQueries, programs],
  );

  const decide = useMutation({
    mutationFn: ({
      programId,
      participantId,
      status,
    }: {
      programId: string;
      participantId: string;
      status: 'accepted' | 'rejected';
    }) => updateProgramParticipant(programId, participantId, { status }),
    onSuccess: (_result, variables) => {
      void qc.invalidateQueries({ queryKey: qk('org', 'participants', variables.programId) });
      success(variables.status === 'accepted' ? 'Application accepted' : 'Application rejected');
    },
    onError: (err) =>
      showError('Could not record the decision', err instanceof Error ? err.message : undefined),
  });

  const [reviewing, setReviewing] = useState<Application | null>(null);

  /*
   * What was not read is not "No applications yet" (docs §96): every
   * programme's participants are one request, so some can fail while others
   * answer. The rows that came back stay under a line that says so.
   */
  const participantsFailed = participantQueries.filter((q) => q.isError && !q.data).length;
  const participantsFetching = participantQueries.some((q) => q.isFetching);
  const retryParticipants = () => participantQueries.forEach((q) => { if (q.isError) void q.refetch(); });
  const reading = orgLoading
    || (Boolean(organizationId) && programsData === undefined && !mainError)
    || participantQueries.some((q) => q.isLoading);

  // Settles with the server: the decision is reported only once stored.
  const onDecide: DecideFn = (application, status) => {
    const programId = (application as Application & { programId?: string }).programId;
    if (!programId) return Promise.resolve({ error: 'This application is not linked to a programme.' });
    return settle(() => decide.mutateAsync({ programId, participantId: application.id, status }));
  };

  /*
   * An organisation with no applications used to see five invented ones
   * (DataVault, "AI Accelerator 2025") - outside the showcase too. It now
   * sees the empty state; the showcase has real rows behind it.
   */
  const isLive = live.length > 0;
  const applications: Application[] = useMemo(
    () =>
      [...live].sort((a, b) =>
        a.status === 'pending' && b.status !== 'pending' ? -1
          : b.status === 'pending' && a.status !== 'pending' ? 1
            : (b.submittedIso ?? '').localeCompare(a.submittedIso ?? ''),
      ),
    [live],
  );
  void slug;

  /*
   * The home's Review opens that application (`?review=<participant id>`)
   * and a programme's "Manage participants" narrows the list to it
   * (`?program=<programme id>`); both pointed at the whole list. Read after
   * mount (the page is prerendered) and applied once the rows arrive.
   */
  const [linked, setLinked] = useState<{ review: string | null; program: string | null } | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setLinked({ review: q.get('review'), program: q.get('program') });
  }, []);
  useEffect(() => {
    if (!linked) return;
    if (linked.review) {
      const found = applications.find((a) => a.id === linked.review);
      if (found) {
        setReviewing(found);
        setLinked((l) => (l ? { ...l, review: null } : l));
      }
    }
    if (linked.program) {
      const found = programs.find((p) => p.id === linked.program);
      if (found) {
        setProgram(found.title);
        setLinked((l) => (l ? { ...l, program: null } : l));
      }
    }
  }, [linked, applications, programs]);


  // The ones waiting for a decision first (docs §115); the sort is stable.
  const filteredApplications = applications.filter((a) => {
    const matchesSearch =
      !search ||
      a.startupName.toLowerCase().includes(search.toLowerCase()) ||
      a.founderName.toLowerCase().includes(search.toLowerCase());
    const matchesProgram = program === 'all' || a.program === program;
    const matchesTab = activeTab === 'all' || a.status === activeTab;
    return matchesSearch && matchesProgram && matchesTab;
  }).sort((a, b) => Number(a.status !== 'pending') - Number(b.status !== 'pending'));

  /** Program names present in the rows on screen, for the filter. */
  const programNames = [...new Set(applications.map((a) => a.program))];

  const statusCounts = {
    all: applications.length,
    pending: applications.filter((a) => a.status === 'pending').length,
    accepted: applications.filter((a) => a.status === 'accepted').length,
    rejected: applications.filter((a) => a.status === 'rejected').length,
  };

  const filtersActive = !!search || program !== 'all' || activeTab !== 'all';
  const clearFilters = () => { setSearch(''); setProgram('all'); setActiveTab('all'); };

  // Offered to the assistant: status and program filters, opening a review,
  // and accept / reject - the decision the review dialog records, refused on
  // the illustrative rows, which have nothing behind them.
  const undecided = filteredApplications.filter((a) => a.status !== 'accepted' && a.status !== 'rejected');
  const byStartup = (list: Application[]) => rowOptions(list, (a) => a.id, (a) => a.startupName);
  const sampleEn = isLive ? undefined : 'These applications are illustrative; there is nothing behind them to decide.';
  const sampleEl = isLive ? undefined : 'Οι αιτήσεις είναι ενδεικτικές· δεν υπάρχει κάτι πίσω τους για απόφαση.';
  usePageList([
    {
      id: 'applications',
      labelEn: 'Applications',
      labelEl: 'Αιτήσεις',
      rows: filteredApplications.map((a) => `${a.startupName} · ${a.founderName} · ${a.program} · ${a.industry}, ${a.stage} · ${a.status.replace('_', ' ')}${a.score != null ? ` · score ${a.score}` : ''}`),
      total: applications.length,
      sample: !isLive,
    },
  ]);
  usePageControls([
    choiceControl('status_tab', 'Application status', 'Κατάσταση αίτησης', [
      { value: 'all', en: 'All', el: 'Όλες' },
      { value: 'pending', en: 'Pending', el: 'Σε αναμονή' },
      { value: 'accepted', en: 'Accepted', el: 'Εγκεκριμένες' },
      { value: 'rejected', en: 'Rejected', el: 'Απορριφθείσες' },
    ], activeTab, setActiveTab),
    choiceControl('program_filter', 'Program filter', 'Φίλτρο προγράμματος', [{ value: 'all', en: 'All programs', el: 'Όλα τα προγράμματα' }, ...programNames.map((p) => ({ value: p, en: p, el: p }))], program, setProgram),
    { id: 'clear_filters', labelEn: 'Clear the application filters', labelEl: 'Καθαρισμός φίλτρων αιτήσεων', writes: false, unavailableEn: filtersActive ? undefined : 'No filter is set.', unavailableEl: filtersActive ? undefined : 'Δεν υπάρχει φίλτρο.', run: clearFilters },
    { id: 'review_application', labelEn: 'Review application', labelEl: 'Αξιολόγηση αίτησης', writes: false, options: byStartup(filteredApplications), run: (v) => { const a = applications.find((x) => x.id === v); if (a) setReviewing(a); } },
    { id: 'accept_application', labelEn: 'Accept application', labelEl: 'Αποδοχή αίτησης', writes: true, options: byStartup(undecided), unavailableEn: sampleEn, unavailableEl: sampleEl, run: (v) => { const a = applications.find((x) => x.id === v); return a ? onDecide(a, 'accepted') : ROW_GONE; } },
    { id: 'reject_application', labelEn: 'Reject application', labelEl: 'Απόρριψη αίτησης', writes: true, options: byStartup(undecided), unavailableEn: sampleEn, unavailableEl: sampleEl, run: (v) => { const a = applications.find((x) => x.id === v); return a ? onDecide(a, 'rejected') : ROW_GONE; } },
  ]);

  // Unread, the page drew its tiles as 0 and its empty state, as if the
  // organisation had nothing in it (docs §96).
  if (orgFailed || (mainError && !programsData)) {
    return (
      <AppShell showHelp>
        <OrgReadFailed en={orgFailed ? undefined : 'Your programmes could not be read just now.'} el={orgFailed ? undefined : 'Τα προγράμματά σας δεν διαβάστηκαν αυτή τη στιγμή.'} busy={orgFetching || mainFetching} onRetry={() => { refetchOrg(); void refetchMain(); }} />
      </AppShell>
    );
  }

  return (
    <AppShell showHelp
      title="Applications"
      description="Review and score startup applications across all your open programs."
    >
      <div className="space-y-6">

        {/* Four tiles (Total, Pending, Accepted, Rejected) repeated the four
            tab counters under them and went (docs §96). Tabs and filters
            show over rows that were read; In review and Shortlisted had no
            status behind them and read 0 forever. */}
        {participantsFailed > 0 && (
          <Card>
            <CardContent>
              <FailedLine
                en={applications.length ? 'Some applications could not be read just now.' : 'Applications could not be read just now.'}
                el={applications.length ? 'Κάποιες αιτήσεις δεν διαβάστηκαν αυτή τη στιγμή.' : 'Οι αιτήσεις δεν διαβάστηκαν αυτή τη στιγμή.'}
                busy={participantsFetching}
                onRetry={retryParticipants}
              />
            </CardContent>
          </Card>
        )}

        {(applications.length > 0 || filtersActive) && (<>
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList>
            <TabsTrigger value="all"><BilingualText en="All" el="Όλες" compact /><Counter value={statusCounts.all} /></TabsTrigger>
            <TabsTrigger value="pending"><BilingualText en="Pending" el="Σε αναμονή" compact /><Counter value={statusCounts.pending} /></TabsTrigger>
            <TabsTrigger value="accepted"><BilingualText en="Accepted" el="Εγκεκριμένες" compact /><Counter value={statusCounts.accepted} /></TabsTrigger>
            <TabsTrigger value="rejected"><BilingualText en="Rejected" el="Απορριφθείσες" compact /><Counter value={statusCounts.rejected} /></TabsTrigger>
          </TabsList>
        </Tabs>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 icon-sm text-muted-foreground" aria-hidden="true" />
            <Input
              aria-label={bilingualInline('Search applications', 'Αναζήτηση αιτήσεων')}
              placeholder={sayOne('Search applications…', 'Αναζήτηση αιτήσεων…')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={program} onValueChange={setProgram}>
            <SelectTrigger aria-label={bilingualAria('Program', 'Πρόγραμμα')} className="w-full sm:w-[200px]">
              <SelectValue placeholder={sayOne('Program', 'Πρόγραμμα')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all"><BilingualText en="All programs" el="Όλα τα προγράμματα" compact /></SelectItem>
              {programNames.map((p) => (
                <SelectItem key={p} value={p}>{p}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        </>)}

        {/* Applications List */}
        <div className="card-grid card-grid-lg">
          {filteredApplications.map((application) => (
            <ApplicationCard
              key={application.id}
              application={application}
              onDecide={isLive ? onDecide : undefined}
              onReview={setReviewing}
            />
          ))}
          {reading && applications.length === 0 && [0, 1, 2].map((i) => <Skeleton key={i} className="col-span-full h-24" />)}
          {!reading && !(participantsFailed > 0 && applications.length === 0) && filteredApplications.length === 0 && (
            <EmptyOrgApplications className="col-span-full"
              filtersActive={filtersActive}
              onClearFilters={clearFilters}
              active={namedFilters(
                namedQuery(search),
                program !== 'all' ? { en: program, el: program } : null,
                namedChoice(activeTab, 'all', {
                  pending: { en: 'Pending', el: 'Σε αναμονή' },
                  accepted: { en: 'Accepted', el: 'Εγκεκριμένες' },
                  rejected: { en: 'Rejected', el: 'Απορριφθείσες' },
                }),
              )}
            />
          )}
        </div>
      </div>
      <Dialog open={reviewing !== null} onOpenChange={(o) => { if (!o) setReviewing(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader icon={Info} tone="neutral">
            <DialogTitle>{reviewing?.startupName}</DialogTitle>
            <DialogDescription>
              {reviewing ? (
                <BilingualText
                  en={`by ${reviewing.founderName} · ${reviewing.program}`}
                  el={`από ${reviewing.founderName} · ${reviewing.program}`}
                  compact
                  wrap
                />
              ) : ''}
            </DialogDescription>
          </DialogHeader>
          {reviewing && (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground"><BilingualText en="Status" el="Κατάσταση" compact /></dt>
              <dd><StatusText value={reviewing.status} /></dd>
              {reviewing.industry ? (
                <>
                  <dt className="text-muted-foreground"><BilingualText en="Industry" el="Κλάδος" compact /></dt>
                  <dd>{reviewing.industry}</dd>
                </>
              ) : null}
              {reviewing.location ? (
                <>
                  <dt className="text-muted-foreground"><BilingualText en="Location" el="Τοποθεσία" compact /></dt>
                  <dd>{reviewing.location}</dd>
                </>
              ) : null}
              <dt className="text-muted-foreground"><BilingualText en="Submitted" el="Υποβλήθηκε" compact /></dt>
              <dd>{reviewing.submittedAt}</dd>
              {reviewing.score != null && (
                <>
                  <dt className="text-muted-foreground"><BilingualText en="Score" el="Βαθμολογία" compact /></dt>
                  <dd>{reviewing.score}</dd>
                </>
              )}
            </dl>
          )}
          <DialogFooter className="gap-2">
            {reviewing && isLive ? (
              <>
                <Button
                  variant="outline"
                  disabled={reviewing.status === 'rejected'}
                  onClick={() => { void onDecide(reviewing, 'rejected'); setReviewing(null); }}
                >
                  <BilingualText en="Reject" el="Απόρριψη" compact />
                </Button>
                <Button
                  disabled={reviewing.status === 'accepted'}
                  onClick={() => { void onDecide(reviewing, 'accepted'); setReviewing(null); }}
                >
                  <BilingualText en="Accept" el="Αποδοχή" compact />
                </Button>
              </>
            ) : (
              <p className="text-xs text-muted-foreground"><BilingualText en="Sample application - decisions write only to live applications." el="Δείγμα αίτησης — οι αποφάσεις γράφονται μόνο σε πραγματικές αιτήσεις." wrap /></p>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
