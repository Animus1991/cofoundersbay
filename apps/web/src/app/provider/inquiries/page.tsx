'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Search,
  MoreVertical,
  Mail,
  Clock,
  CheckCircle,
  XCircle,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RelativeTime } from '@/components/common/RelativeTime';
import { formatRelativeTime, initialsOf } from '@/lib/utils';
import { listServiceInquiries, updateServiceInquiry, type ServiceInquiryItem } from '@/lib/api';
import { useToast } from '@/components/ui/toast';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useDemoData } from '@/contexts/DemoDataContext';
import { cn } from '@/lib/utils';
import { qk } from '@/lib/query-keys';
import { choiceControl, ROW_GONE, rowOptions, usePageControls, usePageList, type PageControlRunResult } from '@/lib/page-controls';
import { BilingualText } from '@/components/common/BilingualText';
import { EmptyState } from '@/components/common/EmptyState';
import { CardFoot, CardHead } from '@/components/common/CardAnatomy';
import { Quoted } from '@/components/common/Quoted';
import { bilingualInline } from '@/lib/i18n/format';
import { StatusText } from '@/components/common/StatusText';
import { Counter } from '@/components/ui/counter';
import { useBilingualString } from '@/lib/i18n/LanguagePreferenceContext';
import { attachDemoPhotos } from '@/lib/demo/photos';
import { PageFacts } from '@/components/common/PageFacts';
import { FactLine } from '@/components/common/FactLine';
import { SampleDataNotice } from '@/components/common/SampleDataNotice';
import { FailedLine } from '@/components/dashboard/SectionCard';
import { bilingualAria } from '@/lib/i18n/format';
import { ASK } from '@/lib/page-questions';

type Inquiry = {
  id: string;
  clientName: string;
  clientAvatar?: string;
  clientCompany?: string;
  service: string;
  message: string;
  receivedAt: string;
  status: 'new' | 'replied' | 'converted' | 'declined';
  budget?: string;
  /** The requester's user id on live rows; Reply and View Profile use it. */
  clientId?: string;
};

function InquiryCard({
  inquiry,
  onStatus,
}: {
  inquiry: Inquiry;
  /** Absent on sample rows: there is no inquiry behind them to update. */
  onStatus?: (inquiry: Inquiry, status: 'in_discussion' | 'accepted' | 'declined') => void;
}) {
  const router = useRouter();
  const statusConfig: Record<string, { color: string; icon: React.ElementType }> = {
    new: { color: 'bg-status-info-bg text-status-info border-status-info-border', icon: Mail },
    replied: { color: 'bg-status-warning-bg text-status-warning border-status-warning-border', icon: Clock },
    converted: { color: 'bg-status-success-bg text-status-success border-status-success-border', icon: CheckCircle },
    declined: { color: 'bg-muted text-muted-foreground border-border', icon: XCircle },
  };

  const config = statusConfig[inquiry.status];
  const StatusIcon = config.icon;
  // A new inquiry's foot carries Reply; the menu said it again (docs §95). It
  // keeps Reply for the others, which have no foot, and the profile for all.
  const footed = inquiry.status === 'new';

  return (
    // The home's Reply opens this card by its id.
    <Card id={`inquiry-${inquiry.id}`} className="scroll-mt-24 transition-all hover:border-primary/30 target:ring-2 target:ring-primary/40 [container-type:inline-size]">
      <CardContent className="space-y-3">
        {/* The card reads as eight equal widths (`.card-eighths`), like the
            scout proposal's: the client's identity holds the first two; the
            inquiry's zone holds the rest — the time and the menu at its right
            edge while the message itself is bound to the middle five eighths.
            Inside a card-grid-lg cell (two across) it stays stacked. */}
        <div className="card-eighths">
          <div className="eighths-head space-y-3">
            <CardHead
              mark={(
                <Avatar className="h-14 w-14">
                  <AvatarImage src={inquiry.clientAvatar} alt="" />
                  <AvatarFallback className="bg-primary/10 font-semibold text-primary-accessible">{initialsOf(inquiry.clientName)}</AvatarFallback>
                </Avatar>
              )}
              title={(
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>{inquiry.clientName}</span>
                  <Badge variant="outline" className={cn('text-xs', config.color)}>
                    <StatusIcon className="mr-1 icon-sm" />
                    <StatusText value={inquiry.status} />
                  </Badge>
                </span>
              )}
              subtitle={inquiry.clientCompany || undefined}
            />
          </div>
          <div className="eighths-zone">
            {/* `eighths-aside`: when the card stacks (three across at 1910),
                the time and the menu join the name's row instead of standing
                alone under it (docs §170). */}
            <div className="eighths-aside flex flex-wrap items-center justify-end gap-2">
              <span className="whitespace-nowrap">
                <RelativeTime date={inquiry.receivedAt} format={formatRelativeTime} />
              </span>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={bilingualAria(`Open inquiry actions for ${inquiry.clientName}`, `Ενέργειες αιτήματος: ${inquiry.clientName}`)}>
                    <MoreVertical className="icon-sm" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {/* All four had no handler. Replying opens a thread with the
                      client and moves the inquiry into discussion; converting
                      accepts it; the statuses are the API's own. */}
                  {footed ? null : (
                  <DropdownMenuItem
                    disabled={!inquiry.clientId}
                    onSelect={() => {
                      if (!inquiry.clientId) return;
                      onStatus?.(inquiry, 'in_discussion');
                      router.push(`/messages?to=${inquiry.clientId}`);
                    }}
                  >
                    <BilingualText en="Reply" el="Απάντηση" compact />
                  </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    disabled={!onStatus || inquiry.status === 'converted'}
                    onSelect={() => onStatus?.(inquiry, 'accepted')}
                  >
                    <BilingualText en="Mark as Converted" el="Σήμανση ως πελάτη" compact />
                  </DropdownMenuItem>
                  {/* The profile is in the menu on every card: the card's foot
                      carries Reply alone (docs §115). */}
                  {inquiry.clientId ? (
                    <DropdownMenuItem asChild>
                      <Link href={`/profiles/${inquiry.clientId}`}><BilingualText en="View Profile" el="Προβολή προφίλ" compact /></Link>
                    </DropdownMenuItem>
                  ) : (
                    <DropdownMenuItem disabled><BilingualText en="View Profile" el="Προβολή προφίλ" compact /></DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    className="text-destructive-accessible"
                    disabled={!onStatus || inquiry.status === 'declined'}
                    onSelect={() => onStatus?.(inquiry, 'declined')}
                  >
                    <BilingualText en="Decline" el="Απόρριψη" compact />
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            {/* `.eighths-text`: the message's five eighths are the zone's own
                columns (3–7 of the card's eight), so the bound is a column
                line, not a percentage approximation of one. */}
            <p className="eighths-text card-body text-muted-foreground"><Quoted>{inquiry.message}</Quoted></p>
          </div>
          {/* The service asked about is a fact, the message the body: the
              facts read as one dotted row under the columns, from the card's
              left edge. The budget the client named was read and never shown. */}
          <div className="card-eighths-facts">
            <FactLine
              className="text-xs font-medium"
              items={[
                <span key="svc" className="first-letter:uppercase">{inquiry.service}</span>,
                inquiry.budget ? <BilingualText key="budget" en={`Budget ${inquiry.budget}`} el={`Προϋπολογισμός ${inquiry.budget}`} compact /> : null,
              ]}
            />
          </div>
        </div>
        {inquiry.status === 'new' && (
          <CardFoot>
                {/* One button (docs §115): Reply, which the menu's Reply does
                    for the others. The client's profile is in the menu. */}
                <Button
                  size="sm"
                  disabled={!inquiry.clientId}
                  onClick={() => {
                    if (!inquiry.clientId) return;
                    onStatus?.(inquiry, 'in_discussion');
                    router.push(`/messages?to=${inquiry.clientId}`);
                  }}
                >
                  <BilingualText en="Reply" el="Απάντηση" compact />
                </Button>
          </CardFoot>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * The page's own row from a service inquiry.
 *
 * `ServiceInquiry` has been in the schema all along with no controller over
 * it, so this screen listed a fixed array while the marketplace sent people
 * off-platform through a `contactUrl`.
 *
 * The page speaks in four states and the model in six; `in_discussion` is
 * what "replied" means, and `cancelled` sits with `declined` because both end
 * the conversation without work.
 */
const INQUIRY_STATE: Record<string, Inquiry['status']> = {
  open: 'new',
  in_discussion: 'replied',
  accepted: 'converted',
  completed: 'converted',
  declined: 'declined',
  cancelled: 'declined',
};

function toPageInquiry(row: ServiceInquiryItem): Inquiry {
  return {
    id: row.id,
    clientName: row.client?.displayName ?? '\u2014',
    clientId: row.client?.id,
    clientAvatar: row.client?.avatarUrl ?? undefined,
    service: row.offer?.title ?? '\u2014',
    message: row.message,
    receivedAt: row.createdAt,
    status: INQUIRY_STATE[row.status] ?? 'new',
    budget:
      row.budgetEstimate != null
        ? new Intl.NumberFormat('en-GB', {
            style: 'currency',
            currency: row.currency,
            maximumFractionDigits: 0,
          }).format(row.budgetEstimate)
        : undefined,
  };
}

/** Shown to a provider with no inquiries yet. */
const MOCK_INQUIRIES: Inquiry[] = attachDemoPhotos([
    {
      id: '1',
      clientName: 'Elena Papadopoulos',
      clientCompany: 'Harbor',
      service: 'Startup Legal Package',
      message: 'Hi, I need help with my startup incorporation documents. We are a team of 3 co-founders and need founder agreements as well.',
      receivedAt: '2026-09-04T08:00:00.000Z',
      status: 'new',
      budget: '€2,000–3,000',
    },
    {
      id: '2',
      clientName: 'Sofia Alexiou',
      clientCompany: 'Meltemi',
      service: 'Financial Model Creation',
      message: 'Looking for help with our Series A financial model. We need 5-year projections with multiple scenarios.',
      receivedAt: '2026-09-03T10:00:00.000Z',
      status: 'replied',
      budget: '€3,500–5,000',
    },
    {
      id: '3',
      clientName: 'Giorgos Vlachos',
      clientCompany: 'Agora B2B',
      service: 'Contract Review',
      message: 'Need to review our terms of service and privacy policy before launch.',
      receivedAt: '2026-09-02T10:00:00.000Z',
      status: 'converted',
      budget: '€1,500',
    },
    {
      id: '4',
      clientName: 'Christina Mavrou',
      clientCompany: 'Aegis Health',
      service: 'Startup Legal Package',
      message: 'Interested in your legal package. Can you provide more details on what is included?',
      receivedAt: '2026-09-01T10:00:00.000Z',
      status: 'new',
      budget: '€2,500',
    },
    {
      id: '5',
      clientName: 'Yannis Petrou',
      clientCompany: 'Kolo Labs',
      service: 'Pitch Deck Design',
      message: 'Looking for a pitch deck redesign for our upcoming fundraise.',
      receivedAt: '2026-08-28T10:00:00.000Z',
      status: 'declined',
      budget: '€800',
    },
  ]);

export default function ProviderInquiriesPage() {
  const sayOne = useBilingualString();
  const { showDemoData } = useDemoData();
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState('all');

  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: qk('provider', 'inquiries'),
    queryFn: () => listServiceInquiries({ side: 'provider', limit: 100 }),
    staleTime: 30_000,
    retry: 0,
  });

  const live = useMemo(() => (data?.inquiries ?? []).map(toPageInquiry), [data]);
  const queryClient = useQueryClient();
  const router = useRouter();
  const { success, error: toastError } = useToast();
  const setStatus = async (inq: Inquiry, status: 'in_discussion' | 'accepted' | 'declined'): Promise<PageControlRunResult> => {
    try {
      await updateServiceInquiry(inq.id, { status });
      if (status !== 'in_discussion') success(status === 'accepted' ? 'Marked as converted' : 'Inquiry declined', inq.clientName);
    } catch (e) {
      toastError('Could not update the inquiry', e instanceof Error ? e.message : undefined);
      return { error: e instanceof Error && e.message ? e.message : 'The inquiry did not change.' };
    } finally {
      void queryClient.invalidateQueries({ queryKey: qk('provider', 'inquiries') });
    }
  };
  const inquiries =
    live.length > 0 ? live : isLoading ? [] : showDemoData ? MOCK_INQUIRIES : [];
  const isSample = live.length === 0 && inquiries.length > 0;
  // An unread list said "You have no inquiries yet" (docs §95).
  const failed = isError && !data;

  // The home's Reply links to #inquiry-<id>; the card exists only once the
  // list is read, so the page brings it into view then.
  useEffect(() => {
    if (!data || typeof window === 'undefined') return;
    const id = window.location.hash.slice(1);
    if (!id.startsWith('inquiry-')) return;
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ block: 'start' });
      el.setAttribute('tabindex', '-1');
      el.focus({ preventScroll: true });
    }
  }, [data]);

  const conversionRate = Math.round((inquiries.filter((i) => i.status === 'converted').length / Math.max(inquiries.length, 1)) * 100);
  const responseRate = Math.round(((inquiries.filter((i) => i.status === 'replied' || i.status === 'converted').length) / Math.max(inquiries.length, 1)) * 100);

  const filteredInquiries = inquiries.filter((i) => {
    const matchesSearch =
      !search ||
      i.clientName.toLowerCase().includes(search.toLowerCase()) ||
      i.service.toLowerCase().includes(search.toLowerCase());
    const matchesTab = activeTab === 'all' || i.status === activeTab;
    return matchesSearch && matchesTab;
  });

  const counts = {
    all: inquiries.length,
    new: inquiries.filter((i) => i.status === 'new').length,
    replied: inquiries.filter((i) => i.status === 'replied').length,
    converted: inquiries.filter((i) => i.status === 'converted').length,
  };

  // Offered to the assistant: the tab and the card menu - reply (which
  // opens the thread and marks the inquiry in discussion), convert, decline.
  // The sample inquiries have no row behind them, as their menus say.
  const sampleEn = live.length > 0 ? undefined : 'These inquiries are samples; there is nothing behind them to update.';
  const sampleEl = live.length > 0 ? undefined : 'Τα αιτήματα είναι δείγματα· δεν υπάρχει κάτι πίσω τους για ενημέρωση.';
  const byClient = (list: Inquiry[]) => rowOptions(list, (i) => i.id, (i) => i.clientName);
  const inquiryById = (id?: string) => inquiries.find((i) => i.id === id);
  usePageList([
    {
      id: 'inquiries',
      labelEn: 'Inquiries',
      labelEl: 'Αιτήματα',
      rows: isLoading ? undefined : filteredInquiries.map((i) => `${i.clientName}${i.clientCompany ? ` (${i.clientCompany})` : ''} · ${i.service} · ${i.status}${i.budget ? ` · budget ${i.budget}` : ''}`),
      total: inquiries.length,
      sample: live.length === 0,
    },
  ]);
  usePageControls([
    choiceControl('inquiry_tab', 'Inquiry filter', 'Φίλτρο αιτημάτων', [
      { value: 'all', en: 'All', el: 'Όλα' },
      { value: 'new', en: 'New', el: 'Νέα' },
      { value: 'replied', en: 'Replied', el: 'Απαντημένα' },
      { value: 'converted', en: 'Converted', el: 'Μετατράπηκαν' },
    ], activeTab, setActiveTab),
    {
      id: 'reply_inquiry',
      labelEn: 'Reply to inquiry',
      labelEl: 'Απάντηση σε αίτημα',
      writes: true,
      options: byClient(filteredInquiries.filter((i) => i.clientId)),
      unavailableEn: sampleEn,
      unavailableEl: sampleEl,
      // The status is stored before the thread opens, and the thread opens
      // in place: a full reload used to cut the request off mid-flight and
      // take the assistant's conversation down with the page.
      run: async (v) => {
        const inq = inquiryById(v);
        if (!inq?.clientId) return ROW_GONE;
        const result = await setStatus(inq, 'in_discussion');
        if (result) return result;
        router.push(`/messages?to=${inq.clientId}`);
      },
    },
    { id: 'convert_inquiry', labelEn: 'Mark inquiry as converted', labelEl: 'Σήμανση αιτήματος ως πελάτη', writes: true, options: byClient(filteredInquiries.filter((i) => i.status !== 'converted')), unavailableEn: sampleEn, unavailableEl: sampleEl, run: (v) => { const inq = inquiryById(v); return inq ? setStatus(inq, 'accepted') : ROW_GONE; } },
    { id: 'decline_inquiry', labelEn: 'Decline inquiry', labelEl: 'Απόρριψη αιτήματος', writes: true, options: byClient(filteredInquiries.filter((i) => i.status !== 'declined')), unavailableEn: sampleEn, unavailableEl: sampleEl, run: (v) => { const inq = inquiryById(v); return inq ? setStatus(inq, 'declined') : ROW_GONE; } },
  ]);

  return (
    <AppShell
      title="Inquiries"
      titleEl="Αιτήματα"
      description="Manage incoming service inquiries"
      descriptionEl="Διαχειριστείτε τα εισερχόμενα αιτήματα για τις υπηρεσίες σας"
    >
      <div className="space-y-6">
        {isSample ? (
          <SampleDataNotice
            surface="Inquiries"
            detail="These inquiries are illustrative; founders who ask about one of your services replace them."
            askAiPrompt={ASK.servicesEmpty}
          />
        ) : null}
        {failed ? (
          <Card>
            <CardContent className="pt-6">
              <FailedLine en="Your inquiries could not be read just now." el="Τα αιτήματά σας δεν διαβάστηκαν αυτή τη στιγμή." busy={isFetching} onRetry={() => void refetch()} />
            </CardContent>
          </Card>
        ) : (
        <>
        {/* The two rates. "6 inquiries · 1 new" were the All and New tabs'
            own counters a second time (docs §95). */}
        <PageFacts
          labelEn="Your inquiries in figures"
          labelEl="Τα αιτήματά σας σε αριθμούς"
          facts={[
            { id: 'response', value: inquiries.length ? `${responseRate}%` : null, en: 'response rate', el: 'ποσοστό απαντήσεων' },
            { id: 'conversion', value: inquiries.length ? `${conversionRate}%` : null, en: 'became clients', el: 'έγιναν πελάτες' },
          ]}
        />

        {/* Search */}
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 icon-sm text-muted-foreground" />
          <Input
            aria-label={bilingualInline("Search inquiries", "Αναζήτηση αιτημάτων")}
            placeholder={sayOne("Search inquiries…", "Αναζήτηση αιτημάτων…")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>

        {/* Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList>
            <TabsTrigger value="all">
              <BilingualText en="All" el="Όλα" compact /> <Counter value={counts.all} />
            </TabsTrigger>
            <TabsTrigger value="new">
              <BilingualText en="New" el="Νέο" compact /> <Counter value={counts.new} />
            </TabsTrigger>
            <TabsTrigger value="replied">
              <BilingualText en="Replied" el="Απαντήθηκε" compact /> <Counter value={counts.replied} />
            </TabsTrigger>
            <TabsTrigger value="converted">
              <BilingualText en="Converted" el="Έγινε πελάτης" compact /> <Counter value={counts.converted} />
            </TabsTrigger>
          </TabsList>

          <TabsContent value={activeTab} className="card-grid card-grid-lg mt-4">
            {filteredInquiries.map((inquiry) => (
              <InquiryCard key={inquiry.id} inquiry={inquiry} onStatus={live.length > 0 ? (i, st) => void setStatus(i, st) : undefined} />
            ))}
            {filteredInquiries.length === 0 && (
              // An empty book says where inquiries come from; a searched one
              // says nothing matched (B2.5).
              <EmptyState
                className="col-span-full"
                illustration={inquiries.length === 0 ? 'message' : 'search'}
                title={inquiries.length === 0
                  ? <BilingualText en="No inquiries yet" el="Δεν υπάρχουν ακόμη αιτήματα" compact />
                  : <BilingualText en="No inquiries found" el="Δεν βρέθηκαν αιτήματα" compact />}
                description={inquiries.length === 0
                  ? <BilingualText en="Founders who ask about one of your live services appear here." el="Οι ιδρυτές που ρωτούν για μια ενεργή υπηρεσία σας εμφανίζονται εδώ." wrap />
                  : <BilingualText en="None in this tab matches the search." el="Κανένα σε αυτή την καρτέλα δεν ταιριάζει με την αναζήτηση." wrap />}
                action={inquiries.length === 0 ? (
                  <Button size="sm" variant="outline" asChild><Link href="/provider/services"><BilingualText en="Your services" el="Οι υπηρεσίες σας" compact /></Link></Button>
                ) : undefined}
              />
            )}
          </TabsContent>
        </Tabs>
        </>
        )}
      </div>
    </AppShell>
  );
}
