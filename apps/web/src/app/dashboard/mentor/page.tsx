'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Calendar,
  DollarSign,
  Star,
  TrendingUp,
  UserCheck,
  Users,
  Video,
  Zap,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { BilingualText } from '@/components/common/BilingualText';
import { HomeNextStep } from '@/components/dashboard/HomeNextStep';
import { MetricTile } from '@/components/dashboard/MetricTile';
import { PersonTile, PersonTileRail } from '@/components/common/PersonTile';
import { EmptyLine, FailedLine, QuickLinks, RowHead, SectionCard } from '@/components/dashboard/SectionCard';
import { bilingualInline } from '@/lib/i18n/format';
import { useSession } from '@/hooks/useSession';
import { useDemoData } from '@/contexts/DemoDataContext';
import { cn, initialsOf } from '@/lib/utils';
import {
  getMeProfile,
  getMentorDashboardStats,
  getMyMentorListing,
  getMyMentorships,
  getMyReceivedMentorRequests,
  getUpcomingMentorshipSessions,
  listMentorBookings,
} from '@/lib/api';
import { fromBooking } from '@/lib/mentoring/sessions';
import { mentorDemoMonthEarnings, mentorDemoRating } from '@/lib/demo/mentor-world';
import { dashboardEl, dashboardEn } from '@/lib/i18n/strings-dashboard';
import { qk, queryKeys } from '@/lib/query-keys';
import { WhatsNewPanel } from '@/components/dashboard/WhatsNewPanel';
import { HomeAskHero } from '@/components/dashboard/HomeAskHero';
import type { PageRailSection } from '@/components/layout/PageRail';
import { YourPagesRow } from '@/components/dashboard/YourPages';
import { HomeShortcuts } from '@/components/dashboard/HomeShortcuts';

import { HomeFold } from '@/components/dashboard/HomeFold';
import { HomeToday } from '@/components/dashboard/HomeToday';
import { formatFee } from '@/lib/mentor-fee';
import { usePublishPageSnapshot } from '@/contexts/PageSnapshotContext';
import { homeSnapshot, mentorHomePriority } from '@/lib/home-snapshot';
import { useBilingualString, useLanguagePreference } from '@/lib/i18n/LanguagePreferenceContext';
import { usePageControls, usePageList } from '@/lib/page-controls';

type MenteeRow = { id: string; name: string; startup: string | null; sessionsCompleted: number; avatarUrl: string | null };
type SessionRow = { id: string; menteeName: string; scheduledAt: string; duration: number; meetingUrl?: string | null };
type RequestRow = { id: string; name: string; message?: string | null; avatarUrl: string | null };

/** "Sat 26 Sep · 10:00" (or "Σάβ 26 Σεπ · 10:00") in the reader's own calendar. */
function sessionWhen(iso: string, locale: 'en-GB' | 'el-GR' = 'en-GB'): string {
  const d = new Date(iso);
  const day = d.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });
  const time = d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return `${day} · ${time}`;
}

function MenteeTile({ mentee }: { mentee: MenteeRow }) {
  return (
    <PersonTile
      userId={mentee.id}
      name={mentee.name}
      avatarUrl={mentee.avatarUrl}
      headline={mentee.startup || <BilingualText en="No startup yet" el="Χωρίς startup ακόμη" compact />}
      reason={{
        en: `${mentee.sessionsCompleted} ${mentee.sessionsCompleted === 1 ? 'session' : 'sessions'}`,
        el: `${mentee.sessionsCompleted} ${mentee.sessionsCompleted === 1 ? 'συνεδρία' : 'συνεδρίες'}`,
      }}
      action={(
        <Button size="sm" className="w-full" asChild aria-label={bilingualInline(`Message ${mentee.name}`, `Μήνυμα σε ${mentee.name}`)}>
          <Link href={mentee.id ? `/messages?to=${mentee.id}` : '/messages'}>
            <BilingualText en="Message" el="Μήνυμα" compact />
          </Link>
        </Button>
      )}
      more={mentee.id ? [
        { key: 'profile', en: 'Full profile', el: 'Πλήρες προφίλ', icon: ArrowRight, href: `/profiles/${mentee.id}` },
      ] : []}
    />
  );
}

/** The next session stands out by its filled Join button; the rest are a quiet list. */
function SessionRowItem({ session, next }: { session: SessionRow; next: boolean }) {
  return (
    <RowHead
      mark={(
        <div data-card-mark="" className={cn('flex h-10 w-10 items-center justify-center rounded-xl', next ? 'bg-primary/10 text-primary-accessible' : 'bg-muted text-muted-foreground')}>
          <Video className="icon-md" aria-hidden="true" />
        </div>
      )}
      title={<span className="block truncate">{session.menteeName}</span>}
      subtitle={(
        <span className="tabular-nums">
          <BilingualText
            en={`${sessionWhen(session.scheduledAt)} · ${session.duration} min`}
            el={`${sessionWhen(session.scheduledAt, 'el-GR')} · ${session.duration} λεπτά`}
            compact
          />
        </span>
      )}
      asideStays
      aside={(
        <Button size="sm" variant={next ? 'default' : 'outline'} asChild>
          {session.meetingUrl ? (
            <a href={session.meetingUrl} target="_blank" rel="noopener noreferrer"><BilingualText en="Join" el="Σύνδεση" compact /></a>
          ) : (
            // "Join" with no meeting link opened the sessions list; it says so.
            <Link href="/mentor/sessions"><BilingualText en="Open" el="Άνοιγμα" compact /></Link>
          )}
        </Button>
      )}
    />
  );
}

function RequestRowItem({ request }: { request: RequestRow }) {
  return (
    <RowHead
      mark={(
        <Avatar className="h-10 w-10">
          <AvatarImage src={request.avatarUrl ?? undefined} alt="" />
          <AvatarFallback className="bg-muted text-foreground">{initialsOf(request.name)}</AvatarFallback>
        </Avatar>
      )}
      title={request.name}
      subtitle={request.message ? <span className="line-clamp-2 first-letter:uppercase">{request.message}</span> : undefined}
      asideStays
      aside={(
        <Button size="sm" variant="outline" asChild>
          <Link href="/mentor/requests"><BilingualText en="Review" el="Εξέταση" compact /></Link>
        </Button>
      )}
    />
  );
}

export default function MentorDashboard() {
  const router = useRouter();
  const [nowMs] = useState(() => Date.now());
  const { hasSession, mounted } = useSession();
  const { showDemoData } = useDemoData();
  // Decimals in the reader's own form: «4.8» and «2.3 ώρες» on a Greek page (§166).
  const { primary } = useLanguagePreference();
  const decimal = (n: number, lang: 'en' | 'el' = primary) =>
    n.toLocaleString(lang === 'el' ? 'el-GR' : 'en-GB', { minimumFractionDigits: 0, maximumFractionDigits: 1 });

  const { data: profile } = useQuery({
    queryKey: queryKeys.me.profile(),
    queryFn: getMeProfile,
    enabled: hasSession && mounted,
  });


  /*
   * Read from the mentorship endpoints the mentor pages use. The figures
   * were constants - 8 mentees, 47 sessions, a 4.8 "based on 32 reviews",
   * "2 new this month", "24 mentees helped", "Top 10% mentor" - with mentees
   * and requests nobody on /mentor/mentees or /mentor/requests had heard of.
   * Earnings and reviews have no endpoint yet; in the showcase they come from
   * the same rows /mentor/earnings and /mentor/reviews list, and outside it
   * the cards say there is nothing recorded rather than showing a number.
   */
  const enabled = hasSession && mounted;
  const { data: stats } = useQuery({
    queryKey: qk('mentorships', 'dashboard', 'mentor'),
    queryFn: getMentorDashboardStats,
    enabled,
    retry: 0,
  });
  const { data: relData, isLoading: relLoading, isError: relError, isFetching: relFetching, refetch: refetchRel } = useQuery({
    queryKey: qk('mentorships', 'mentor'),
    queryFn: () => getMyMentorships('mentor'),
    enabled,
    retry: 0,
  });
  const { data: sessionData, isLoading: sessionLoading, isError: sessionError, isFetching: sessionFetching, refetch: refetchSessions } = useQuery({
    queryKey: qk('mentorships', 'sessions-upcoming'),
    queryFn: getUpcomingMentorshipSessions,
    enabled,
    retry: 0,
  });
  // "Accepting requests: Active" was written in; it is the listing's switch.
  const { data: listing, isError: listingError } = useQuery({
    queryKey: qk('mentors', 'listing', 'me'),
    queryFn: getMyMentorListing,
    enabled,
    retry: 0,
  });
  const { data: requestData, isLoading: requestsLoading, isError: requestsError, isFetching: requestsFetching, refetch: refetchRequests } = useQuery({
    queryKey: qk('mentorships', 'requests-received'),
    queryFn: getMyReceivedMentorRequests,
    enabled,
    retry: 0,
  });
  // Founders' direct bookings (the /mentoring store) count on the mentor's
  // calendar too - before this read they were invisible here.
  const { data: bookingData, isLoading: bookingLoading, isError: bookingError, refetch: refetchBookings } = useQuery({
    queryKey: qk('mentorships', 'bookings', 'mentor'),
    queryFn: () => listMentorBookings('mentor'),
    enabled,
    retry: 0,
  });

  const relationships = relData?.relationships ?? [];
  const activeRelationships = relationships.filter((r) => r.status === 'active');
  const relById = new Map(relationships.map((r) => [r.id, r]));
  // The endpoint returns both sides of the reader's calendar; this page is
  // the sessions they give.
  const upcomingSessions = (sessionData?.sessions ?? [])
    .filter((x) => relById.has(x.relationshipId))
    .map((x) => ({
      id: x.id,
      menteeName: relById.get(x.relationshipId)?.mentee?.displayName ?? 'Mentee',
      scheduledAt: x.scheduledAt,
      duration: x.duration,
      meetingUrl: x.meetingUrl,
    }));
  const requestedBookings = (bookingData?.bookings ?? []).filter((b) => b.status === 'requested');
  const upcomingBookings = (bookingData?.bookings ?? [])
    .filter((b) => b.status === 'requested' || b.status === 'confirmed')
    .map((b) => {
      // These are bookings with this mentor, so the other person is the
      // founder: read without a viewer, the row named the mentor themself.
      const u = fromBooking(b, b.mentorId);
      return {
        id: b.id,
        menteeName: u.counterpart.displayName,
        scheduledAt: u.startAt,
        duration: u.durationMin ?? 0,
        meetingUrl: u.meetingUrl,
      };
    });
  const upcomingAll = [...upcomingSessions, ...upcomingBookings].sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const mentees = activeRelationships.map((r) => ({
    id: r.menteeId,
    name: r.mentee?.displayName ?? 'Mentee',
    startup: r.mentee?.headline?.replace(/^Founder at /, '') ?? null,
    sessionsCompleted: r.totalSessions,
    avatarUrl: r.mentee?.avatarUrl ?? null,
  }));
  const pendingRequests = (requestData?.requests ?? [])
    .filter((r) => r.status === 'pending')
    .map((r) => ({ id: r.id, name: r.requester?.displayName ?? 'Founder', message: r.message, avatarUrl: r.requester?.avatarUrl ?? null }));

  /*
   * Unread, the home said "0 mentees · In progress now", "0 · Nothing
   * scheduled", "No upcoming sessions scheduled." and an impact of 0/0/0.
   * Each figure waits for its read; each section says what was not read
   * (docs §94).
   */
  const relFailed = relError && !relData;
  const requestsFailed = requestsError && !requestData;
  const sessionsFailed = relFailed || (sessionError && !sessionData) || (bookingError && !bookingData);
  const menteesKnown = !relLoading && (stats != null || relData != null || relFailed);
  const sessionsKnown = !relLoading && !sessionLoading && !bookingLoading && (sessionData != null || sessionError) && (bookingData != null || bookingError);
  const accepting = listing ? listing.isAcceptingRequests !== false : listingError ? null : listing === null ? true : null;

  const month = showDemoData ? mentorDemoMonthEarnings() : null;
  const rating = showDemoData ? mentorDemoRating() : null;
  const averageRating = stats?.averageRating ?? rating?.average ?? null;
  const mentorStats = {
    activeMentees: stats?.activeMentees ?? activeRelationships.length,
    totalSessions: stats?.totalSessions ?? relationships.reduce((sum, r) => sum + r.totalSessions, 0),
    completedMentorships: stats?.completedMentorships ?? relationships.filter((r) => r.status === 'completed').length,
    upcomingSessions: upcomingAll.length,
    avgRating: averageRating == null ? '\u2014' : averageRating.toLocaleString(primary === 'el' ? 'el-GR' : 'en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
    hoursThisMonth: month ? Math.round((month.paidMinutes / 60) * 10) / 10 : null,
    pendingThisMonth: month?.pending ?? 0,
    earningsThisMonth: month ? formatFee(month.amount) : null,
  };

  // A requested booking may appear in the calendar, but cannot be a Join-now recommendation.
  const requestedIds = new Set(requestedBookings.map((b) => b.id));
  const nextSession = upcomingAll.find((s) => !requestedIds.has(s.id));
  const nextSessionMinsAway = nextSession
    ? Math.round((new Date(nextSession.scheduledAt).getTime() - nowMs) / 60000)
    : null;
  const sessionSoon = Boolean(
    nextSession && nextSessionMinsAway !== null && nextSessionMinsAway <= 60 && nextSessionMinsAway > 0,
  );
  const priority = mentorHomePriority({ sessionSoon, bookings: requestedBookings.length, requests: pendingRequests.length, session: Boolean(nextSession) });
  const say = useBilingualString();
  usePublishPageSnapshot('/dashboard/mentor', homeSnapshot({
    title: say('Mentor home', 'Αρχική μέντορα'),
    loading: !mounted || relLoading || sessionLoading || bookingLoading || requestsLoading,
    failed: relFailed || sessionsFailed || requestsFailed,
    demo: showDemoData,
    summary: say('Your mentees, upcoming sessions and requests awaiting a decision.', 'Οι καθοδηγούμενοι, οι επόμενες συνεδρίες και τα αιτήματα που περιμένουν απόφαση.'),
    figures: {
      [say('Active mentees', 'Ενεργοί καθοδηγούμενοι')]: !menteesKnown || (relFailed && !stats) ? null : mentorStats.activeMentees,
      [say('Upcoming sessions', 'Επόμενες συνεδρίες')]: !sessionsKnown || sessionsFailed ? null : mentorStats.upcomingSessions,
      [say('Bookings awaiting confirmation', 'Κρατήσεις προς επιβεβαίωση')]: bookingData ? requestedBookings.length : null,
      [say('Mentorship requests', 'Αιτήματα καθοδήγησης')]: requestData ? pendingRequests.length : null,
      [say('Next confirmed session', 'Επόμενη επιβεβαιωμένη συνεδρία')]: nextSession ? `${nextSession.menteeName} · ${sessionWhen(nextSession.scheduledAt, say('en-GB', 'el-GR') as 'en-GB' | 'el-GR')}` : null,
    },
    actions: ['get_mentorship_sessions', 'get_mentor_requests'],
  }));

  usePageList([
    {
      id: 'mentorship_requests',
      labelEn: 'Mentorship requests',
      labelEl: 'Αιτήματα καθοδήγησης',
      rows: !mounted || requestsLoading ? undefined : pendingRequests.map((r) => `${r.name}${r.message ? ` · ${r.message}` : ''}`),
      rowsEl: !mounted || requestsLoading ? undefined : pendingRequests.map((r) => `${r.name}${r.message ? ` · ${r.message}` : ''}`),
    },
    {
      id: 'upcoming_sessions',
      labelEn: 'Upcoming sessions',
      labelEl: 'Επόμενες συνεδρίες',
      rows: !mounted || !sessionsKnown ? undefined : upcomingAll.map((s) => `${s.menteeName} · ${sessionWhen(s.scheduledAt, 'en-GB')} · ${s.duration} min`),
      rowsEl: !mounted || !sessionsKnown ? undefined : upcomingAll.map((s) => `${s.menteeName} · ${sessionWhen(s.scheduledAt, 'el-GR')} · ${s.duration} λεπτά`),
    },
    {
      id: 'active_mentees',
      labelEn: 'Active mentees',
      labelEl: 'Ενεργοί καθοδηγούμενοι',
      rows: !mounted || !menteesKnown ? undefined : mentees.map((m) => `${m.name}${m.startup ? ` · ${m.startup}` : ''} · ${m.sessionsCompleted} sessions`),
      rowsEl: !mounted || !menteesKnown ? undefined : mentees.map((m) => `${m.name}${m.startup ? ` · ${m.startup}` : ''} · ${m.sessionsCompleted} συνεδρίες`),
    },
  ]);

  usePageControls([
    { id: 'open_requests', labelEn: 'Review mentorship requests', labelEl: 'Εξέταση αιτημάτων καθοδήγησης', writes: false, run: () => router.push('/mentor/requests') },
    { id: 'open_sessions', labelEn: 'Open mentor sessions', labelEl: 'Άνοιγμα συνεδριών μέντορα', writes: false, run: () => router.push('/mentor/sessions') },
    { id: 'open_availability', labelEn: 'Manage mentor availability', labelEl: 'Διαχείριση διαθεσιμότητας μέντορα', writes: false, run: () => router.push('/mentor/availability') },
  ]);

  if (!mounted) {
    return (
      <AppShell showHelp>
        <div className="space-y-6">
          <Skeleton className="h-10 w-64" />
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
            {[...Array(4)].map((_, i) => (
              <Skeleton key={i} className="h-28" />
            ))}
          </div>
        </div>
      </AppShell>
    );
  }

  // A booking waits on the mentor, not the founder: the waiting tone. The
  // order is the same on every home - a session within the hour, then what
  // waits on you, then what comes next.
  const bookingWaiting = requestedBookings.length > 0 ? (
    <HomeNextStep
      tone="waiting"
      kickerEn="Waiting on you"
      kickerEl="Σας περιμένει"
      titleEn={`${requestedBookings.length} ${requestedBookings.length === 1 ? 'booking awaits' : 'bookings await'} your confirmation`}
      titleEl={`${requestedBookings.length} ${requestedBookings.length === 1 ? 'κράτηση περιμένει' : 'κρατήσεις περιμένουν'} την επιβεβαίωσή σας`}
      href="/mentor/sessions"
      glyph="calendar"
      actionEn="Review"
      actionEl="Εξέταση"
    />
  ) : null;


  /* The shortcuts and the reader's pages live in the page's tools, one
     gesture away — the question box is alone on the page, as on the
     founder's home (docs §116/§125). */
  const rail: PageRailSection[] = [
    {
      id: 'pages',
      glyph: 'bookmark',
      labelEn: 'Your pages',
      labelEl: 'Οι σελίδες σας',
      content: <YourPagesRow />,
    },
    {
      id: 'shortcuts',
      glyph: 'spark',
      labelEn: 'Quick actions',
      labelEl: 'Γρήγορες ενέργειες',
      content: <HomeShortcuts role="mentor" pages={false} />,
    },
  ];
  return (
    <AppShell titleSrOnly askAi={false} showHelp rail={rail}
      description="Sessions, mentee requests, reviews, and earnings at a glance."
      descriptionEl="Συνεδρίες, αιτήματα καθοδηγούμενων, αξιολογήσεις και έσοδα με μια ματιά."
    >
      <div className="space-y-6">
        <HomeAskHero role="mentor" showWaiting={false} band name={profile?.profile?.displayName} lead={{ en: dashboardEn('mentor_lead'), el: dashboardEl('mentor_lead') }} />
        <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
          <MetricTile
            family="people"
            icon={Users}
            label="Active mentees"
            labelEl="Ενεργοί καθοδηγούμενοι"
            value={!menteesKnown || (relFailed && !stats) ? '\u2014' : mentorStats.activeMentees}
            caption={!menteesKnown || (relFailed && !stats) ? undefined : mentorStats.completedMentorships ? `${mentorStats.completedMentorships} completed before` : 'In progress now'}
            captionEl={!menteesKnown || (relFailed && !stats) ? undefined : mentorStats.completedMentorships ? (mentorStats.completedMentorships === 1 ? '1 ολοκληρώθηκε νωρίτερα' : `${mentorStats.completedMentorships} ολοκληρώθηκαν νωρίτερα`) : 'Σε εξέλιξη τώρα'}
            href="/mentor/mentees"
          />
          <MetricTile
            family="time"
            icon={Calendar}
            label="Upcoming sessions"
            labelEl="Επόμενες συνεδρίες"
            value={!sessionsKnown || sessionsFailed ? '\u2014' : mentorStats.upcomingSessions}
            caption={!sessionsKnown || sessionsFailed ? undefined : nextSession ? `Next ${sessionWhen(nextSession.scheduledAt)}` : 'Nothing scheduled'}
            captionEl={!sessionsKnown || sessionsFailed ? undefined : nextSession ? `Επόμενη ${sessionWhen(nextSession.scheduledAt, 'el-GR')}` : 'Τίποτα προγραμματισμένο'}
            href="/mentor/sessions"
          />
          <MetricTile
            family="money"
            icon={DollarSign}
            label="Earnings this month"
            labelEl="Έσοδα μήνα"
            value={mentorStats.earningsThisMonth ?? '\u2014'}
            caption={mentorStats.hoursThisMonth != null ? `${decimal(mentorStats.hoursThisMonth, 'en')}h paid${mentorStats.pendingThisMonth ? ` · ${mentorStats.pendingThisMonth} pending` : ''}` : 'Paid sessions appear on Earnings'}
            captionEl={mentorStats.hoursThisMonth != null ? `${decimal(mentorStats.hoursThisMonth, 'el')} ώρες πληρωμένες${mentorStats.pendingThisMonth ? ` · ${mentorStats.pendingThisMonth} σε εκκρεμότητα` : ''}` : 'Οι πληρωμένες συνεδρίες εμφανίζονται στα Έσοδα'}
            href="/mentor/earnings"
          />
          <MetricTile
            family="time"
            icon={Star}
            label="Average rating"
            labelEl="Μέση βαθμολογία"
            value={mentorStats.avgRating}
            caption={rating ? `From ${rating.count} reviews` : averageRating != null ? 'Across your reviews' : stats ? 'No reviews recorded yet' : undefined}
            captionEl={rating ? `Από ${rating.count} αξιολογήσεις` : averageRating != null ? 'Από τις αξιολογήσεις σας' : stats ? 'Καμία αξιολόγηση ακόμα' : undefined}
            href="/mentor/reviews"
          />
        </div>
        <HomeToday />

        {/* One next step, before everything else. Within the hour it stays the
            status line; otherwise the next session, or the first request. */}
        {priority === 'booking' ? bookingWaiting : priority === 'soon' && nextSession ? (
          <HomeNextStep
            kickerEn={`Starts in ${nextSessionMinsAway} min`}
            kickerEl={`Ξεκινά σε ${nextSessionMinsAway} λεπ.`}
            title={nextSession.menteeName}
            href={nextSession.meetingUrl || '/mentor/sessions'}
            external={Boolean(nextSession.meetingUrl)}
            glyph="calendar"
            actionEn={nextSession.meetingUrl ? 'Join now' : 'Open session'}
            actionEl={nextSession.meetingUrl ? 'Συμμετοχή τώρα' : 'Άνοιγμα συνεδρίας'}
          />
        ) : priority === 'session' && nextSession ? (
          <HomeNextStep
            kickerEn="Next session"
            kickerEl="Επόμενη συνεδρία"
            title={nextSession.menteeName}
            reasonEn={sessionWhen(nextSession.scheduledAt, 'en-GB')}
            reasonEl={sessionWhen(nextSession.scheduledAt, 'el-GR')}
            href={nextSession.meetingUrl || '/mentor/sessions'}
            external={Boolean(nextSession.meetingUrl)}
            actionEn={nextSession.meetingUrl ? 'Join' : 'Open'}
            actionEl={nextSession.meetingUrl ? 'Συμμετοχή' : 'Άνοιγμα'}
          />
        ) : priority === 'request' && pendingRequests[0] ? (
          <HomeNextStep
            tone="waiting"
            kickerEn="Mentorship request"
            kickerEl="Αίτημα καθοδήγησης"
            title={pendingRequests[0].name}
            href="/mentor/requests"
            actionEn="Review"
            actionEl="Εξέταση"
          />
        ) : null}

        {/* Four figures, each a different fact and each linking to its rows.
            Rating and hours were drawn twice (a tile and a tinted banner). */}

        <HomeFold storageKey="cfb.dashboard.mentor.full">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            {/* Requests lead when there are any: they wait on this mentor. */}
            {(pendingRequests.length > 0 || requestsFailed || requestsLoading) && (
              <SectionCard
                title="Mentorship requests"
                titleEl="Αιτήματα καθοδήγησης"
                count={requestData ? pendingRequests.length : undefined}
                icon={Zap} iconTint="warning"
                action={{ href: '/mentor/requests', label: 'All', labelEl: 'Όλα' }}
                contentClassName="card-rows"
              >
                {requestsLoading && <Skeleton className="h-16" data-testid="mentor-requests-loading" />}
                {requestsFailed && <FailedLine en="Your mentorship requests could not be read just now." el="Τα αιτήματα καθοδήγησης δεν διαβάστηκαν αυτή τη στιγμή." busy={requestsFetching} onRetry={() => { void refetchRequests(); }} />}
                {pendingRequests.map((request) => (
                  <RequestRowItem key={request.id} request={request} />
                ))}
              </SectionCard>
            )}

            <SectionCard title="Upcoming sessions" titleEl="Επόμενες συνεδρίες" icon={Calendar} iconTint="primary" action={{ href: '/mentor/sessions', label: 'All', labelEl: 'Όλες' }} contentClassName="card-rows">
              {upcomingAll.map((session, i) => (
                <SessionRowItem key={session.id} session={session} next={i === 0} />
              ))}
              {sessionsFailed ? (
                <FailedLine en="Your sessions could not be read just now." el="Οι συνεδρίες σας δεν διαβάστηκαν αυτή τη στιγμή." busy={sessionFetching} onRetry={() => { void refetchSessions(); void refetchBookings(); }} />
              ) : sessionsKnown && upcomingAll.length === 0 && <EmptyLine en="No upcoming sessions scheduled." el="Δεν υπάρχουν προγραμματισμένες συνεδρίες." />}
            </SectionCard>

            <SectionCard title="Your mentees" titleEl="Οι καθοδηγούμενοί σας" icon={UserCheck} iconTint="primary" action={{ href: '/mentor/mentees', label: 'All', labelEl: 'Όλοι' }}>
              {/* The people rail the home draws (docs §134): the same 200px
                  portrait tiles where plain rows used to sit; Message stays
                  the verb, the profile joins the tile's menu. */}
              <PersonTileRail bare labelEn="Your mentees" labelEl="Οι καθοδηγούμενοί σας">
                {mentees.map((mentee) => (
                  <MenteeTile key={mentee.id} mentee={mentee} />
                ))}
              </PersonTileRail>
              {relFailed ? (
                <FailedLine en="Your mentees could not be read just now." el="Οι καθοδηγούμενοί σας δεν διαβάστηκαν αυτή τη στιγμή." busy={relFetching} onRetry={() => void refetchRel()} />
              ) : menteesKnown && mentees.length === 0 && <EmptyLine en="Accepted requests become mentees here." el="Τα αιτήματα που αποδέχεστε εμφανίζονται εδώ ως καθοδηγούμενοι." />}
            </SectionCard>
          </div>

          <div className="space-y-6">
{/* The role's pages this home does not already open from a tile or a section: the rest were listed twice on one screen (docs §101). */}
            <QuickLinks
              label="Mentor pages"
              labelEl="Σελίδες μέντορα"
              links={[
                // Requests open from their own section while any wait.
                ...(pendingRequests.length ? [] : [{ href: '/mentor/requests', icon: UserCheck, label: 'Mentorship requests', labelEl: 'Αιτήματα' }]),
                { href: '/mentor/profile', icon: TrendingUp, label: 'Mentor profile', labelEl: 'Προφίλ μέντορα' },
              ]}
            />

            <SectionCard title="Your impact" titleEl="Ο αντίκτυπός σας" contentClassName="space-y-2">
              {!menteesKnown ? (
                <p className="text-sm text-muted-foreground">{'\u2014'}</p>
              ) : relFailed && !stats ? (
                // 0 · 0 · 0 for figures that were not read.
                <p className="text-sm text-muted-foreground"><BilingualText en="Your mentorships could not be read just now." el="Οι καθοδηγήσεις σας δεν διαβάστηκαν αυτή τη στιγμή." stacked wrap /></p>
              ) : [
                { en: 'Founders mentored', el: 'Ιδρυτές που καθοδηγήσατε', value: relationships.length },
                { en: 'Sessions given', el: 'Συνεδρίες', value: mentorStats.totalSessions },
                { en: 'Mentorships completed', el: 'Ολοκληρωμένες καθοδηγήσεις', value: mentorStats.completedMentorships },
              ].map((row) => (
                <div key={row.en} className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="text-muted-foreground">
                    <BilingualText en={row.en} el={row.el} />
                  </span>
                  <span className="font-semibold tabular-nums">{row.value}</span>
                </div>
              ))}
            </SectionCard>

            <SectionCard title="Availability" titleEl="Διαθεσιμότητα" contentClassName="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm">
                  <BilingualText en="Accepting requests" el="Δέχεστε αιτήματα" />
                </span>
                {accepting == null ? (
                  <span className="text-sm text-muted-foreground">{'\u2014'}</span>
                ) : accepting ? (
                  <Badge variant="success"><BilingualText en="On" el="Ναι" compact /></Badge>
                ) : (
                  <Badge variant="secondary"><BilingualText en="Paused" el="Σε παύση" compact /></Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                <BilingualText
                  en="Founders can request you while this is on; the switch is on the availability page, with the hours you offer."
                  el="Οι ιδρυτές μπορούν να σας στείλουν αίτημα όσο είναι ενεργό· ο διακόπτης είναι στη σελίδα διαθεσιμότητας, μαζί με τις ώρες σας."
                  wrap
                />
              </p>
              <Button variant="secondary" size="sm" className="w-full" asChild>
                <Link href="/mentor/availability"><BilingualText en="Manage availability" el="Διαχείριση διαθεσιμότητας" compact /></Link>
              </Button>
            </SectionCard>
          </div>
        </div>

        {/* After the work. The next session and the figures stay the first
            glance; this list is what shipped, and it is still one press away. */}
        <WhatsNewPanel audience="mentor" />
        </HomeFold>
      </div>
    </AppShell>
  );
}
