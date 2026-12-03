'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import Link from 'next/link';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUp, EyeOff, Flag, Pencil, Trash2, UserMinus } from 'lucide-react';
import { acceptsInterest, contactKinds, findPromiseClaims, INTEREST_BUDGET_COPY, NEED_CARD_LIMITS } from '@cofounderbay/shared';
import { BilingualText } from '@/components/common/BilingualText';
import { CardHead } from '@/components/common/CardAnatomy';
import { CardMoreMenu, type CardMoreItem } from '@/components/common/CardMoreMenu';
import { CoverImage } from '@/components/common/CoverImage';
import { EmptyState } from '@/components/common/EmptyState';
import { RelativeTime } from '@/components/common/RelativeTime';
import { ReportBlockModal } from '@/components/common/ReportBlockModal';
import { ContactWarning } from '@/components/commitments/ContactWarning';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { FailedLine } from '@/components/dashboard/SectionCard';
import { SectionSticker } from '@/components/dashboard/SectionSticker';
import { SectionLink } from '@/components/home/SectionLink';
import type { MatchConnection } from '@/components/common/MatchCard';
import { FEED_SAY_COPY, FeedHiddenLine, type FeedSayChoice } from '@/components/feed/FeedHiddenLine';
import { POST_TYPE_CONFIG } from '@/components/feed/PostCard';
import { PostComments } from '@/components/feed/PostComments';
import { PostMedia } from '@/components/feed/PostMedia';
import { PostReactions, postCounts } from '@/components/feed/PostReactions';
import { SubjectFoot } from '@/components/social/SubjectFoot';
import { PostText } from '@/components/social/PostText';
import { PostEditor } from '@/components/feed/PostEditor';
import { postMarks } from '@/components/feed/PostCard';
import { useOwnPost } from '@/hooks/useOwnPost';
import { useSocialActions, useSocialSummary } from '@/hooks/useSocial';
import { socialKey, type SocialSummary } from '@/lib/social';
import { TOP_BANNER_STACK } from '@/components/layout/useTopBannerHeight';
import { useConnectionActions } from '@/hooks/useConnectionWith';
import { useFeedReactions, useFeedSay } from '@/hooks/useFeedReactions';
import { useStoredUser } from '@/hooks/useStoredUser';
import {
  acceptsApplications,
  applyToProgram,
  getFeedPreferences,
  getMeProfile,
  getMyPrograms,
  getPersonalizedFeed,
  listPrograms,
  rsvpEvent,
  searchProfiles,
  sendConnectionRequest,
  type EventItem,
  type FeedPost,
  type SearchHit,
} from '@/lib/api';
import { commitmentRefusal, expressCommitmentInterest, getInterestBudget, listCommitmentCards, type CommitmentCard } from '@/lib/commitments-api';
import { authorRelation, curateSinceVisit, filterFeed, type FeedAct, type FeedItem, type FeedTab } from '@/lib/home-feed';
import { bilingualAria } from '@/lib/i18n/format';
import { useBilingualString } from '@/lib/i18n/LanguagePreferenceContext';
import { translate } from '@/lib/i18n/translate';
import { useDateFormat } from '@/lib/i18n/useDateFormat';
import { explainMatch, viewerFacts } from '@/lib/match-explain';
import { choiceControl, rowOptions, usePageControls, usePageList, type PageControlRunResult } from '@/lib/page-controls';
import { qk, queryKeys } from '@/lib/query-keys';
import { homeAudience } from '@/lib/role-home';
import { homeEventSections, homeEventsQuery } from '@/lib/home-events';
import { readLastVisit } from '@/lib/since-last-visit';
import { getFollowing, getUpdatesFeed } from '@/lib/updates-api';
import { cn, formatRelativeTime, initialsOf } from '@/lib/utils';

const DAY = 86_400_000;
const FIRST = 8;
/** Entries revealed each time the reader nears the end of the wall. */
const STEP = 8;
/** Posts per read, and the reads the wall makes as the reader scrolls; then the Feed carries on. */
const POSTS_PAGE = 6;
const POST_PAGES = 5;
/** How often the wall asks whether anyone has posted since it was read (docs §188). */
const POLL_MS = 60_000;
/** Joined within this many days: after that someone is simply a member. */
const NEW_MEMBER_DAYS = 30;

/** One count, said in both languages: «23 θα έρθουν», "1 going". */
const countOf = (n: number, en: [string, string], el: [string, string]) => ({
  en: `${n} ${n === 1 ? en[0] : en[1]}`,
  el: `${n} ${n === 1 ? el[0] : el[1]}`,
});

/**
 * What the wall's cards can do in place (docs §188): connect with someone,
 * answer an event — and what was already sent this visit, so a card says
 * "Sent" at once.
 */
type WallActs = {
  connectionOf: (userId: string) => MatchConnection;
  connect: (userId: string) => void;
  accept: (userId: string) => void;
  rsvp: (eventId: string, going: boolean) => void;
  /** `kind:id` being written now. */
  pending: ReadonlySet<string>;
  /** `kind:id` sent this visit. */
  done: ReadonlySet<string>;
  markDone: (key: string) => void;
};

const ACT_STYLE = 'h-8 rounded-full px-3 text-xs font-medium';
const ACT_LIVE = 'text-primary-accessible hover:bg-primary/10 hover:text-primary-accessible';
const ACT_DONE = 'text-muted-foreground disabled:opacity-100';

/**
 * The card's one thing to do, in words (docs §188): «Θα έρθω», «Ενδιαφέρομαι»,
 * «Σύνδεση», «Αίτηση» — a quiet button in the card's corner, never a framed
 * one (§172), and the word changes once it is done. Interest and an
 * application open a one-line note under the card first, as their own pages
 * ask; going and connecting are one press, and going is pressed again to
 * take it back.
 */
function FeedAction({ item, act, wall, noteOpen, onOpenNote }: {
  item: FeedItem;
  act: FeedAct;
  wall: WallActs;
  noteOpen: boolean;
  onOpenNote: () => void;
}) {
  const named = (en: string, el: string) => bilingualAria(`${en}: ${item.title}`, `${el}: ${item.title}`);
  if (act.kind === 'rsvp') {
    const busy = wall.pending.has(`event:${act.eventId}`);
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-pressed={act.going}
        aria-label={act.going ? named('Going — take it back', 'Θα έρθετε — αναίρεση') : named('I’ll go', 'Θα έρθω')}
        disabled={busy}
        onClick={() => wall.rsvp(act.eventId, !act.going)}
        className={cn(ACT_STYLE, act.going ? 'text-status-success hover:bg-status-success-bg hover:text-status-success' : ACT_LIVE)}
        data-feed-action=""
      >
        {act.going ? <BilingualText en="Going" el="Θα έρθετε" compact /> : <BilingualText en="I’ll go" el="Θα έρθω" compact />}
      </Button>
    );
  }
  if (act.kind === 'connect') {
    const state = wall.done.has(`person:${act.userId}`) ? 'sent' : wall.connectionOf(act.userId);
    if (state === 'connected') {
      return (
        <Button variant="ghost" size="sm" asChild className={cn(ACT_STYLE, ACT_LIVE)}>
          <Link href={`/messages?to=${encodeURIComponent(act.userId)}`} aria-label={named('Message', 'Μήνυμα')} data-feed-action="">
            <BilingualText en="Message" el="Μήνυμα" compact />
          </Link>
        </Button>
      );
    }
    if (state === 'sent') {
      return (
        <Button type="button" variant="ghost" size="sm" disabled aria-label={named('Request sent', 'Το αίτημα στάλθηκε')} className={cn(ACT_STYLE, ACT_DONE)} data-feed-action="">
          <BilingualText en="Sent" el="Στάλθηκε" compact />
        </Button>
      );
    }
    const busy = wall.pending.has(`person:${act.userId}`);
    return state === 'received' ? (
      <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => wall.accept(act.userId)} aria-label={named('Accept the request', 'Αποδοχή αιτήματος')} className={cn(ACT_STYLE, ACT_LIVE)} data-feed-action="">
        <BilingualText en="Accept" el="Αποδοχή" compact />
      </Button>
    ) : (
      <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => wall.connect(act.userId)} aria-label={named('Connect', 'Σύνδεση')} className={cn(ACT_STYLE, ACT_LIVE)} data-feed-action="">
        <BilingualText en="Connect" el="Σύνδεση" compact />
      </Button>
    );
  }
  const key = act.kind === 'interest' ? `need:${act.cardId}` : `program:${act.programId}`;
  const sent = (act.kind === 'interest' ? act.sent : act.applied) || wall.done.has(key);
  if (sent) {
    return (
      <Button type="button" variant="ghost" size="sm" disabled className={cn(ACT_STYLE, ACT_DONE)} data-feed-action="">
        {act.kind === 'interest' ? <BilingualText en="Sent" el="Στάλθηκε" compact /> : <BilingualText en="Applied" el="Κάνατε αίτηση" compact />}
      </Button>
    );
  }
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-expanded={noteOpen}
      aria-label={act.kind === 'interest' ? named('I’m interested', 'Ενδιαφέρομαι') : named('Apply', 'Αίτηση')}
      onClick={onOpenNote}
      className={cn(ACT_STYLE, ACT_LIVE)}
      data-feed-action=""
    >
      {act.kind === 'interest' ? <BilingualText en="I’m interested" el="Ενδιαφέρομαι" compact /> : <BilingualText en="Apply" el="Αίτηση" compact />}
    </Button>
  );
}

/**
 * The one-line note interest and an application carry (docs §188), under the
 * card, with the same rules as their own pages: no contact details or
 * promises in an interest note, and the budget of answers waiting on
 * authors. The note is optional; Send is the card's one filled button.
 */
function FeedNote({ item, act, onClose, onSent }: {
  item: FeedItem;
  act: Extract<FeedAct, { kind: 'interest' | 'apply' }>;
  onClose: () => void;
  onSent: () => void;
}) {
  const sayOne = useBilingualString();
  const queryClient = useQueryClient();
  const { success } = useToast();
  const [note, setNote] = useState('');
  const [error, setError] = useState<{ en: string; el: string } | null>(null);
  const fieldId = useId();
  const interest = act.kind === 'interest';
  const budget = useQuery({ queryKey: qk('commitments', 'interest-budget'), queryFn: getInterestBudget, enabled: interest, retry: 0 });
  const full = interest && budget.data ? budget.data.left <= 0 : false;
  const blocked = interest && (contactKinds(note).length > 0 || findPromiseClaims(note).length > 0);
  const send = useMutation({
    mutationFn: async () => {
      if (act.kind === 'interest') await expressCommitmentInterest(act.cardId, note.trim());
      else await applyToProgram(act.programId, note.trim() ? { coverNote: note.trim() } : undefined);
    },
    onSuccess: () => {
      if (interest) {
        success('Interest sent', 'The author sees your profile and your note.');
        void queryClient.invalidateQueries({ queryKey: qk('commitments'), refetchType: 'none' });
      } else {
        success('Application sent', item.title);
        void queryClient.invalidateQueries({ queryKey: qk('programs'), refetchType: 'none' });
      }
      onSent();
    },
    onError: (err) => setError(interest
      ? commitmentRefusal(err)
      : { en: err instanceof Error && err.message ? err.message : 'The application could not be sent.', el: 'Η αίτηση δεν στάλθηκε. Δοκιμάστε ξανά.' }),
  });
  return (
    <form
      className="relative z-[2] space-y-2 sm:ps-[3.25rem]"
      onSubmit={(e) => { e.preventDefault(); if (!blocked && !full && !send.isPending) send.mutate(); }}
      data-feed-note={act.kind}
    >
      <label htmlFor={fieldId} className="block text-xs font-medium text-foreground">
        {interest
          ? <BilingualText en="What you bring (optional)" el="Τι φέρνετε (προαιρετικό)" compact />
          : <BilingualText en="Why you are a good fit (optional)" el="Γιατί ταιριάζετε (προαιρετικό)" compact />}
      </label>
      <Textarea
        id={fieldId}
        rows={2}
        autoFocus
        value={note}
        maxLength={interest ? NEED_CARD_LIMITS.note : 2000}
        onChange={(e) => { setNote(e.target.value); if (error) setError(null); }}
        placeholder={interest
          ? sayOne('I have shipped… and could start with…', 'Έχω παραδώσει… και θα μπορούσα να ξεκινήσω με…')
          : sayOne('What you are building and what you want from the programme…', 'Τι χτίζετε και τι θέλετε από το πρόγραμμα…')}
        className="min-h-[64px] resize-none rounded-2xl border-0 bg-muted/60 px-4 py-2.5 transition-colors hover:bg-muted/80 focus-visible:bg-muted/50"
      />
      {interest ? <ContactWarning text={note} promises /> : null}
      {full ? <p className="text-xs text-muted-foreground"><BilingualText en={INTEREST_BUDGET_COPY.en} el={INTEREST_BUDGET_COPY.el} wrap /></p> : null}
      {error ? <p role="alert" className="text-xs text-destructive-accessible"><BilingualText en={error.en} el={error.el} compact wrap /></p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={blocked || full || send.isPending} aria-busy={send.isPending || undefined}>
          {interest
            ? <BilingualText en="Send interest" el="Αποστολή ενδιαφέροντος" compact />
            : <BilingualText en="Send the application" el="Υποβολή αίτησης" compact />}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          <BilingualText en="Cancel" el="Άκυρο" compact />
        </Button>
      </div>
    </form>
  );
}

/**
 * One entry to a card (docs §118, §188): who, why it is here, what it says,
 * and what can be done with it right here. The card is still one way in — a
 * link laid under the whole card (`data-feed-open`), named by its words — and
 * its controls sit above that link, so a press on one never opens the page:
 * the action in the corner, the «…» menu, a post's reactions and comments,
 * its link. A post's pictures read inside it; an event's or a programme's
 * cover stands beside the words (§143).
 */
function FeedCard({ item, linkRef, wall, onSay, onReport, social, ownPost = false }: {
  item: FeedItem;
  linkRef?: Ref<HTMLAnchorElement>;
  wall: WallActs;
  /** The reader wrote this post: Edit and Delete instead of the reader's say (docs §190). */
  ownPost?: boolean;
  /** The entry's counts from the wall's one read (docs §189); null while it is on its way. */
  social?: SocialSummary | null;
  /** The reader's say over this entry; absent on their own. */
  onSay?: (choice: FeedSayChoice) => void;
  /** Report a post's author. */
  onReport?: () => void;
}) {
  const id = useId();
  const reactions = useFeedReactions();
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const own = useOwnPost();
  const subtitle = item.place
    ? <>{item.subtitle ? <>{item.subtitle} · </> : null}<span>{item.place}</span></>
    : item.subtitle;
  // What members wrote is read at the text's own ink; a line the platform
  // composed stays quiet (docs §173).
  const authored = item.kind === 'post' || item.kind === 'update' || item.kind === 'need';
  const post = item.post;
  const act = item.act;
  const ownMenu: CardMoreItem[] = ownPost && item.post ? [
    { key: 'edit', en: 'Edit', el: 'Επεξεργασία', icon: Pencil, onSelect: () => setEditing(true) },
    { key: 'delete', en: 'Delete', el: 'Διαγραφή', icon: Trash2, onSelect: () => { if (item.post) void own.remove(item.post); }, destructive: true },
  ] : [];
  const menu: CardMoreItem[] = ownMenu.length ? ownMenu : onSay ? [
    { key: 'not_interested', en: FEED_SAY_COPY.not_interested.menu.en, el: FEED_SAY_COPY.not_interested.menu.el, icon: EyeOff, onSelect: () => onSay('not_interested') },
    ...(item.authorId ? [{ key: 'less_from_member', en: FEED_SAY_COPY.less_from_member.menu.en, el: FEED_SAY_COPY.less_from_member.menu.el, icon: UserMinus, onSelect: () => onSay('less_from_member') }] : []),
    ...(onReport ? [{ key: 'report', en: 'Report', el: 'Αναφορά', icon: Flag, onSelect: onReport, destructive: true }] : []),
  ] : [];
  const noteAct = act && (act.kind === 'interest' || act.kind === 'apply') ? act : null;
  return (
    <article data-feed-item={item.kind} className="group/feed">
      {/* From sm the cover stands beside the words, the height of the card:
          a 220px band across 1070px made a picture card three text cards
          tall (docs §143). A cover that fails leaves no column (§77). */}
      <Card className="card-interactive relative overflow-hidden sm:flex sm:items-stretch">
        {/* The way in: under everything, so the card's own controls answer
            first. Its name is the card's word for it and the title. */}
        <Link
          ref={linkRef}
          href={item.href}
          className="absolute inset-0 z-[1] rounded-[inherit] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          aria-labelledby={`${id}-open ${id}-title`}
          data-feed-open=""
        >
          <span id={`${id}-open`} className="sr-only"><BilingualText en={item.action.en} el={item.action.el} compact /></span>
        </Link>
        <CardContent className="min-w-0 flex-1 space-y-3">
          <CardHead
            mark={(
              <Avatar className={cn('h-10 w-10 shrink-0', item.mark.square && 'rounded-xl')} data-keep-icon="">
                {item.mark.src ? <AvatarImage src={item.mark.src} alt="" className={item.mark.square ? 'rounded-xl' : undefined} /> : null}
                <AvatarFallback className={cn('bg-primary/10 font-semibold text-primary-accessible', item.mark.square && 'rounded-xl')}>{initialsOf(item.mark.name)}</AvatarFallback>
              </Avatar>
            )}
            title={<span id={`${id}-title`} className="transition-colors group-has-[[data-feed-open]:hover]/feed:text-primary-accessible">{item.title}</span>}
            subtitle={subtitle}
            // When it happened is part of why it is here: «Από ιδρυτή που
            // ακολουθείτε · πριν 2 ημ.», and how many answered closes the
            // line: «Εκδήλωση · 23 θα έρθουν» (docs §174, §188).
            meta={(
              <>
                <BilingualText en={item.why.en} el={item.why.el} compact wrap />
                {item.when ? <> · <span className="whitespace-nowrap"><RelativeTime date={item.when} format={formatRelativeTime} /></span></> : null}
                {post ? postMarks(post).map((m) => <span key={m.key}> · <span className="whitespace-nowrap" data-post-mark={m.key}><BilingualText en={m.en} el={m.el} compact /></span></span>) : null}
                {item.proof ? <> · <span className="whitespace-nowrap" data-feed-proof=""><BilingualText en={item.proof.en} el={item.proof.el} compact /></span></> : null}
              </>
            )}
            // A lone «…» stays at the right on a phone; with an action
            // beside it, both move under the words there (CardHead).
            asideStays={!act}
            aside={act || menu.length ? (
              <span className="relative z-[2] flex items-center gap-1">
                {act ? <FeedAction item={item} act={act} wall={wall} noteOpen={noteOpen} onOpenNote={() => setNoteOpen(true)} /> : null}
                <CardMoreMenu name={item.title} items={menu} className="h-8 w-8 rounded-full" />
              </span>
            ) : undefined}
          />
          {post && editing ? (
            <PostEditor post={post} onDone={() => setEditing(false)} className="relative z-[2] sm:ps-[3.25rem]" />
          ) : post ? (
            // A post's #topics, @names and addresses can be followed (docs §190).
            <PostText text={post.content} className={cn('card-body line-clamp-3 first-letter:uppercase sm:ps-[3.25rem]', 'text-foreground')} />
          ) : item.body ? <p className={cn('card-body line-clamp-3 first-letter:uppercase sm:ps-[3.25rem]', authored ? 'text-foreground' : 'text-muted-foreground')} data-feed-body="">{item.body}</p> : null}
          {post ? <PostMedia images={post.images} link={post.link} className="sm:ps-[3.25rem]" /> : null}
          {noteAct && noteOpen ? (
            <FeedNote
              item={item}
              act={noteAct}
              onClose={() => setNoteOpen(false)}
              onSent={() => { wall.markDone(noteAct.kind === 'interest' ? `need:${noteAct.cardId}` : `program:${noteAct.programId}`); setNoteOpen(false); }}
            />
          ) : null}
          {post ? (
            <PostReactions
              className="relative z-[2] border-t-0 pt-0 sm:ms-[3.25rem]"
              post={post}
              onLike={() => void reactions.like(post)}
              onBookmark={() => void reactions.save(post)}
              onShare={() => void reactions.share(post)}
              commentsOpen={commentsOpen}
              onToggleComments={() => setCommentsOpen((open) => !open)}
            />
          ) : null}
          {post && commentsOpen ? <PostComments post={post} className="sm:ms-[3.25rem]" /> : null}
          {/* On a phone the cover reads with the entry, before its answers,
              as a post's pictures do (docs §190); from sm it stands beside. */}
          {!post ? <CoverImage src={item.image} className="rounded-xl sm:hidden" /> : null}
          {/* An update, a need, an event, a programme: the same foot and
              conversation as a post (docs §189). */}
          {!post && item.social ? (
            <SubjectFoot
              subject={item.social}
              summary={social}
              className="relative z-[2] border-t-0 pt-0 sm:ms-[3.25rem]"
              commentsClassName="sm:ms-[3.25rem]"
            />
          ) : null}
        </CardContent>
        {post ? null : <CoverImage src={item.image} className="hidden sm:block sm:aspect-auto sm:max-h-none sm:min-h-[132px] sm:w-56 sm:shrink-0 sm:self-stretch lg:w-64" />}
      </Card>
    </article>
  );
}

// The same four tabs as /feed (docs §190).
const TABS = {
  for_you: { en: 'For you', el: 'Για εσάς' },
  network: { en: 'My network', el: 'Το δίκτυό μου' },
  orgs: { en: 'Organisations', el: 'Φορείς' },
  trending: { en: 'Trending', el: 'Τάσεις' },
} as const;

const RELATION_WHY = {
  self: { en: 'Your post', el: 'Η ανάρτησή σας' },
  connection: { en: 'From a connection', el: 'Από σύνδεσή σας' },
  following: { en: 'From someone you follow', el: 'Από μέλος που ακολουθείτε' },
  community: { en: 'From the community', el: 'Από την κοινότητα' },
} as const;

type Said = { choice: FeedSayChoice; item: FeedItem };

/**
 * What is happening around the reader — the wall (docs §173, §188): the
 * posts, updates, needs, programmes and events the platform really holds,
 * each saying why it is here, and each answered where it is read — a like,
 * a comment, «Θα έρθω», «Ενδιαφέρομαι», «Σύνδεση», «Αίτηση». The tabs keep
 * the same list: everything, the reader's network, or what organisations
 * publish. Nothing already shown higher on the page appears twice.
 *
 * What arrived since the last visit comes first, above one thin line; more
 * appears as the reader scrolls, and the Feed carries on after; posts
 * written while the page is open wait behind «N νέες αναρτήσεις» instead of
 * moving the wall. The «…» on each card takes "Not interested" and "Less
 * from this member", each with Undo in the card's place.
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
  const queryClient = useQueryClient();
  const { success, error: showError } = useToast();
  const [tab, setTab] = useState<FeedTab>('for_you');
  const [shown, setShown] = useState(FIRST);
  const pickTab = (next: FeedTab) => { setTab(next); setShown(FIRST); };
  const sectionRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const moreId = useId();
  // "Show more" pressed by hand hands the keyboard to the first entry it
  // reveals (docs §118); revealed by scrolling, the focus stays put.
  const focusFrom = useRef<number | null>(null);

  const profile = useQuery({ queryKey: queryKeys.me.profile(), queryFn: getMeProfile, staleTime: 60_000, retry: 0 });
  const members = useQuery({ queryKey: qk('search', 'profiles', 'newest'), queryFn: () => searchProfiles({ sortBy: 'recent', limit: 8 }), staleTime: 60_000, retry: 0 });
  const updates = useQuery({ queryKey: qk('founder-updates', 'feed'), queryFn: getUpdatesFeed, staleTime: 60_000, retry: 0 });
  const needs = useQuery({ queryKey: qk('commitments', 'cards', 'home-feed'), queryFn: () => listCommitmentCards({}), staleTime: 60_000, retry: 0 });
  // The side list's own read, under its key: the events after its three are
  // the wall's, so the same answer serves both and nothing repeats.
  const events = useQuery(homeEventsQuery);
  const programs = useQuery({ queryKey: qk('programs', 'home-feed'), queryFn: () => listPrograms({ limit: 6 }), staleTime: 60_000, retry: 0 });
  // Which programmes the reader already applied to, so «Αίτηση» says so.
  const myPrograms = useQuery({ queryKey: qk('programs', 'mine'), queryFn: getMyPrograms, staleTime: 60_000, retry: 0, enabled: (programs.data?.programs?.length ?? 0) > 0 });
  // The posts, a page at a time as the reader scrolls (docs §188).
  const wallPosts = useInfiniteQuery({
    queryKey: qk('feed', 'home-wall'),
    initialPageParam: 0,
    queryFn: ({ pageParam }) => getPersonalizedFeed(pageParam ? { limit: POSTS_PAGE, offset: pageParam as number } : { limit: POSTS_PAGE }),
    getNextPageParam: (last, all) => (last?.hasMore && all.length < POST_PAGES ? all.reduce((n, page) => n + (page?.posts?.length ?? 0), 0) : undefined),
    staleTime: 60_000,
    retry: 0,
  });
  // Who the reader follows (the My network tab reads them too) and, only
  // while that tab is open, the network-scoped posts read.
  const following = useQuery({ queryKey: qk('follows', 'list'), queryFn: getFollowing, staleTime: 60_000, retry: 0 });
  const networkPosts = useQuery({ queryKey: qk('feed', 'home-feed', 'network'), queryFn: () => getPersonalizedFeed({ limit: 6, scope: 'following' }), staleTime: 60_000, retry: 0, enabled: tab === 'network' });
  // The week's most answered posts, as /feed's Trending tab ranks them (docs §190).
  const trendingPosts = useQuery({ queryKey: qk('feed', 'home-feed', 'trending'), queryFn: () => getPersonalizedFeed({ limit: 12, refresh: true }), staleTime: 60_000, retry: 0, enabled: tab === 'trending' });
  // The reader's say over the wall: entries that are not for them, members
  // they see less of (docs §188). Read before the wall is laid out, so
  // nothing moves when it arrives; a failed read lays it out without.
  const prefs = useQuery({ queryKey: qk('feed', 'preferences'), queryFn: getFeedPreferences, retry: 0 });
  // Once laid out, the wall does not blank again while a later read of the
  // same answer is on its way (a post refreshes every feed read).
  const sayLaidOut = useRef(false);
  if (prefs.isError || (prefs.isSuccess && !prefs.isFetching)) sayLaidOut.current = true;
  const sayReady = sayLaidOut.current;

  const sources = tab === 'network'
    ? [members, updates, needs, events, programs, wallPosts, following, networkPosts]
    : tab === 'trending'
      ? [members, updates, needs, events, programs, wallPosts, following, trendingPosts]
      : [members, updates, needs, events, programs, wallPosts, following];
  const missing = sources.filter((q) => q.isError && q.data === undefined);
  const loading = sources.some((q) => q.isLoading) || !sayReady;

  // ── Acting in place (docs §188) ────────────────────────────────────────
  const { accept } = useConnectionActions(Boolean(myId), myId);
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());
  const [done, setDone] = useState<ReadonlySet<string>>(() => new Set());
  const busy = (key: string, on: boolean) => setPending((before) => {
    const next = new Set(before);
    if (on) next.add(key); else next.delete(key);
    return next;
  });
  const markDone = useCallback((key: string) => setDone((before) => new Set(before).add(key)), []);
  const wall: WallActs = {
    connectionOf: (userId) => connectionOf?.(userId) ?? 'none',
    connect: (userId) => {
      const key = `person:${userId}`;
      busy(key, true);
      sendConnectionRequest({ receiverId: userId })
        .then(() => {
          markDone(key);
          success('Connection request sent successfully');
          void queryClient.invalidateQueries({ queryKey: qk('connections') });
        })
        .catch(() => showError('Could not send request'))
        .finally(() => busy(key, false));
    },
    accept: (userId) => {
      const key = `person:${userId}`;
      busy(key, true);
      void accept(userId).finally(() => busy(key, false));
    },
    rsvp: (eventId, going) => {
      const key = `event:${eventId}`;
      busy(key, true);
      rsvpEvent(eventId, going ? 'going' : 'not_going')
        .then(() => {
          // The side list reads the same answer, so both say it at once.
          queryClient.setQueryData<{ events: EventItem[] }>(homeEventsQuery.queryKey, (old) => (old ? {
            ...old,
            events: old.events.map((e) => (e.id === eventId ? {
              ...e,
              viewerRsvp: going ? 'going' : 'not_going',
              attendeesCount: Math.max(0, e.attendeesCount + (going ? (e.viewerRsvp === 'going' ? 0 : 1) : (e.viewerRsvp === 'going' ? -1 : 0))),
            } : e)),
          } : old));
          void queryClient.invalidateQueries({ queryKey: qk('events'), refetchType: 'none' });
          success(going ? 'You’re going' : 'You’re no longer going');
        })
        .catch((err) => showError('Could not answer the event', err instanceof Error ? err.message : 'Please try again'))
        .finally(() => busy(key, false));
    },
    pending,
    done,
    markDone,
  };

  // ── The reader's say, with Undo in place ───────────────────────────────
  const say = useFeedSay();
  const reactions = useFeedReactions();
  const [said, setSaid] = useState<ReadonlyMap<string, Said>>(() => new Map());
  const [undoing, setUndoing] = useState<string | null>(null);
  const [reporting, setReporting] = useState<{ id: string; name: string } | null>(null);
  const write = (item: FeedItem, choice: FeedSayChoice, on: boolean) => {
    if (choice === 'less_from_member' && item.authorId) return say.quietAuthor(item.authorId, on);
    if (item.post) return say.hidePost(item.post.id, on);
    if (item.dismissKey) return say.dismissEntry(item.dismissKey, on);
    return Promise.resolve(false);
  };
  const choose = async (item: FeedItem, choice: FeedSayChoice) => {
    if (await write(item, choice, true)) setSaid((before) => new Map(before).set(item.id, { choice, item }));
  };
  const undo = async (entry: Said) => {
    setUndoing(entry.item.id);
    const ok = await write(entry.item, entry.choice, false);
    setUndoing(null);
    if (ok) setSaid((before) => { const next = new Map(before); next.delete(entry.item.id); return next; });
  };

  // ── Since the last visit (docs §188) ───────────────────────────────────
  const [lastVisit, setLastVisit] = useState<number | null>(null);
  useEffect(() => { setLastVisit(readLastVisit()); }, []);

  const items = useMemo(() => {
    if (!sayReady) return [];
    const now = Date.now();
    const list: FeedItem[] = [];
    const viewer = viewerFacts(profile.data?.profile ?? null);
    const relCtx = {
      myId,
      connected: (id: string) => connectionOf?.(id) === 'connected',
      followed: new Set((following.data ?? []).map((p) => p.id)),
    };
    const quietSet = new Set(prefs.data?.quietAuthors ?? []);
    const dismissed = new Set(prefs.data?.dismissed ?? []);
    const push = (item: FeedItem) => {
      if (item.dismissKey && dismissed.has(item.dismissKey)) return;
      list.push(item.authorId && quietSet.has(item.authorId) ? { ...item, quiet: true } : item);
    };

    // Someone new who also fits is told once, as new.
    const fresh = (members.data?.hits ?? [])
      .filter((m) => m?.userId && m.userId !== profile.data?.profile?.userId && !shownAbove.has(m.userId))
      .filter((m) => m.createdAt != null && now - m.createdAt * 1000 <= NEW_MEMBER_DAYS * DAY)
      .slice(0, 3);
    const freshIds = new Set(fresh.map((m) => m.userId));

    people.filter((p) => p?.userId && !shownAbove.has(p.userId) && !freshIds.has(p.userId)).slice(0, 4).forEach((p, i) => {
      const reason = explainMatch(p, viewer, { nowMs: now })[0];
      push({
        id: `person-${p.userId}`,
        kind: 'person',
        at: -i,
        why: reason ? { en: reason.en, el: reason.el } : { en: 'Fits what you are looking for', el: 'Ταιριάζει με όσα ψάχνετε' },
        title: p.displayName ?? '',
        subtitle: p.headline ?? undefined,
        mark: { name: p.displayName ?? '', src: p.avatarUrl },
        href: `/profiles/${p.userId}`,
        action: { en: 'See profile', el: 'Προφίλ' },
        authorId: p.userId,
        dismissKey: `person:${p.userId}`,
        act: { kind: 'connect', userId: p.userId },
      });
    });

    fresh.forEach((m) => {
      const joined = (m.createdAt as number) * 1000;
      const reason = explainMatch(m, viewer, { nowMs: now })[0];
      push({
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
        authorId: m.userId,
        dismissKey: `member:${m.userId}`,
        act: { kind: 'connect', userId: m.userId },
      });
    });

    // Updates come only from people the reader follows — always network.
    (updates.data ?? []).forEach((u) => {
      push({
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
        authorId: u.author.id,
        dismissKey: `update:${u.id}`,
        social: { kind: 'update', id: u.id },
      });
    });

    (needs.data ?? []).filter((c) => !c.isMine).slice(0, 4).forEach((c: CommitmentCard) => {
      const relation = authorRelation(c.owner.id, relCtx);
      push({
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
        authorId: c.owner.id,
        dismissKey: `need:${c.id}`,
        social: { kind: 'need', id: c.id },
        act: acceptsInterest(c.outcome) || c.myThreadId ? { kind: 'interest', cardId: c.id, sent: Boolean(c.myThreadId) } : undefined,
        proof: c.interestCount ? countOf(c.interestCount, ['interested', 'interested'], ['ενδιαφέρεται', 'ενδιαφέρονται']) : undefined,
      });
    });

    homeEventSections(events.data?.events).feed.forEach((e, i) => {
      const full = e.capacity != null && e.attendeesCount >= e.capacity && e.viewerRsvp !== 'going';
      const hosting = Boolean(myId) && e.host?.id === myId;
      push({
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
        dismissKey: `event:${e.id}`,
        social: { kind: 'event', id: e.id },
        act: hosting || full ? undefined : { kind: 'rsvp', eventId: e.id, going: e.viewerRsvp === 'going' },
        proof: e.attendeesCount > 0 ? countOf(e.attendeesCount, ['going', 'going'], ['θα έρθει', 'θα έρθουν']) : undefined,
      });
    });

    const appliedTo = new Set((myPrograms.data?.programs ?? []).map((p) => p.id));
    (programs.data?.programs ?? [])
      .filter((p) => p.applicationDeadline && Date.parse(p.applicationDeadline) > now)
      .forEach((p, i) => {
        const deadline = fmtDate(p.applicationDeadline as string, { day: 'numeric', month: 'short' });
        const open = acceptsApplications(p) && !(p.capacity != null && p.participantCount >= p.capacity);
        const applied = appliedTo.has(p.id);
        push({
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
          dismissKey: `program:${p.id}`,
          social: { kind: 'program', id: p.id },
          act: open || applied ? { kind: 'apply', programId: p.id, applied } : undefined,
          proof: p.applicationCount > 0 ? countOf(p.applicationCount, ['application', 'applications'], ['αίτηση', 'αιτήσεις']) : undefined,
        });
      });

    // The reader's own posts lead, then — only on My network — that scoped
    // read's posts, then the wall's. The first copy of an id wins, and a
    // cached tab read cannot change For you (docs §173); the reader's own
    // post reads from the latest copy the server sent, so its likes and
    // comments are live (docs §188).
    const pagePosts = (wallPosts.data?.pages ?? []).flatMap((page) => page?.posts ?? []);
    const scoped = tab === 'network' ? networkPosts.data?.posts ?? [] : tab === 'trending' ? trendingPosts.data?.posts ?? [] : [];
    const trendRank = new Map((tab === 'trending' ? trendingPosts.data?.posts ?? [] : []).map((p, i) => [p.id, i]));
    const latestCopy = new Map([...scoped, ...pagePosts].map((p) => [p.id, p]));
    const mergedPosts: { post: FeedPost; self: boolean }[] = [];
    const seenPosts = new Set<string>();
    for (const [source, self] of [[myPosts, true], [scoped, false], [pagePosts, false]] as const) {
      for (const post of source) {
        if (seenPosts.has(post.id)) continue;
        seenPosts.add(post.id);
        mergedPosts.push({ post: self ? latestCopy.get(post.id) ?? post : post, self });
      }
    }

    mergedPosts.forEach(({ post: p, self }) => {
      const relation = self ? 'self' : authorRelation(p.author?.id, relCtx);
      const kindLabel = p.type !== 'update' ? POST_TYPE_CONFIG[p.type] : null;
      const why = RELATION_WHY[relation];
      push({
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
        // The post's own page (docs §189).
        href: `/feed/${encodeURIComponent(p.id)}`,
        action: { en: 'See the post', el: 'Δείτε την ανάρτηση' },
        when: p.createdAt,
        authorId: relation === 'self' ? undefined : p.author?.id,
        post: p,
        ...(trendRank.has(p.id) ? { trend: trendRank.get(p.id) } : {}),
      });
    });

    return list;
  }, [sayReady, prefs.data, profile.data, people, shownAbove, members.data, updates.data, needs.data, events.data, programs.data, myPrograms.data, wallPosts.data, networkPosts.data, trendingPosts.data, following.data, myPosts, myId, me, fmtDate, connectionOf, tab]);

  const visible = useMemo(() => filterFeed(items, tab), [items, tab]);
  // Trending keeps the server's order; every other tab mixes the kinds (docs §173, §190).
  const { items: curated, earlierFrom } = useMemo(
    () => (tab === 'trending' ? { items: visible.slice(0, shown), earlierFrom: null } : curateSinceVisit(visible, shown, lastVisit)),
    [tab, visible, shown, lastVisit],
  );
  const more = visible.length - curated.length;
  // An all-failed read is not an empty feed: publish no rows rather than zero.
  const canReportRows = !loading && (missing.length === 0 || curated.length > 0);

  // ── Continuity: more as the reader scrolls, then the Feed (docs §188) ──
  const sentinel = useRef<HTMLDivElement>(null);
  const canFetchMore = Boolean(wallPosts.hasNextPage) && !wallPosts.isFetchingNextPage;
  const nearEnd = useRef<() => void>(() => {});
  nearEnd.current = () => {
    if (loading) return;
    if (more > 0) setShown((count) => count + STEP);
    else if (canFetchMore) void wallPosts.fetchNextPage();
  };
  useEffect(() => {
    const el = sentinel.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    // Observed afresh whenever the wall grows, so a sentinel still in view
    // after a reveal asks again.
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) nearEnd.current();
    }, { rootMargin: '0px 0px 360px 0px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, [shown, more > 0, canFetchMore, loading, curated.length]);
  useEffect(() => {
    if (focusFrom.current === null) return;
    const links = sectionRef.current?.querySelectorAll<HTMLAnchorElement>('[data-feed-open]');
    links?.[focusFrom.current]?.focus();
    focusFrom.current = null;
  }, [shown]);
  const revealByHand = () => {
    if (more > 0) {
      focusFrom.current = curated.length;
      setShown((count) => count + STEP);
    } else if (canFetchMore) {
      void wallPosts.fetchNextPage();
    }
  };
  const theEnd = !loading && more === 0 && !wallPosts.hasNextPage && curated.length > 0;

  // ── New posts while the page is open (docs §188) ───────────────────────
  // The wall asks every minute, while the tab is in view, whether anyone has
  // posted since it was read. Nothing moves by itself: a quiet «N νέες
  // αναρτήσεις» waits at the top until the reader asks for them.
  const [latest, setLatest] = useState<FeedPost[]>([]);
  const wallReady = wallPosts.isSuccess;
  useEffect(() => {
    if (!wallReady) return;
    let stop = false;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      getPersonalizedFeed({ limit: POSTS_PAGE })
        .then((answer) => { if (!stop) setLatest(answer?.posts ?? []); })
        .catch(() => { /* a missed check is caught by the next one */ });
    }, POLL_MS);
    return () => { stop = true; window.clearInterval(timer); };
  }, [wallReady]);
  const arrived = useMemo(() => {
    const known = [...(wallPosts.data?.pages ?? []).flatMap((page) => page?.posts ?? []), ...(networkPosts.data?.posts ?? []), ...myPosts];
    const knownIds = new Set(known.map((p) => p.id));
    const newest = known.reduce((max, p) => Math.max(max, Date.parse(p.createdAt) || 0), 0);
    return latest.filter((p) => !knownIds.has(p.id) && p.author?.id !== myId && (Date.parse(p.createdAt) || 0) > newest);
  }, [latest, wallPosts.data, networkPosts.data, myPosts, myId]);
  const [catchingUp, setCatchingUp] = useState(false);
  const showArrived = async () => {
    setCatchingUp(true);
    try {
      await wallPosts.refetch();
      if (tab === 'network') await networkPosts.refetch();
      if (tab === 'trending') await trendingPosts.refetch();
      setLatest([]);
    } finally {
      setCatchingUp(false);
    }
    sectionRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    headingRef.current?.focus({ preventScroll: true });
  };

  // What is around the reader, as the entries say it, and the controls.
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
    item.proof?.[lang],
    ...(item.post ? postCounts(item.post, lang) : []),
  ].filter(Boolean).join(' · ');
  const onWall = curated.filter((item) => !said.has(item.id));
  // One read for the counts under every update, need, event and programme on
  // the wall (docs §189); a post carries its own.
  const subjects = onWall.flatMap((item) => (item.social && !item.post ? [item.social] : []));
  const socialRead = useSocialSummary(subjects);
  const socialActions = useSocialActions();
  // An update, a need, an event or a programme, offered to the assistant
  // the way a post's like and save are (docs §189).
  const entriesOnWall = onWall.filter((item) => item.social && !item.post && socialRead.items[socialKey(item.social)]);
  const entryOptions = (pick: (s: SocialSummary) => boolean) => rowOptions(
    entriesOnWall.filter((item) => pick(socialRead.items[socialKey(item.social!)])),
    (item) => socialKey(item.social!),
    (item) => item.title,
  );
  const answerEntry = async (key: string | undefined, how: 'react' | 'save'): Promise<PageControlRunResult> => {
    const item = entriesOnWall.find((i) => i.social && socialKey(i.social) === key);
    if (!item?.social) return { error: 'That entry is not on the page.' };
    const ok = how === 'react' ? await socialActions.react(item.social) : await socialActions.save(item.social);
    return ok ? undefined : { error: 'The change could not be saved.' };
  };
  usePageList([
    {
      id: 'around_you',
      labelEn: `Around you — ${TABS[tab].en}`,
      labelEl: `Γύρω σας — ${TABS[tab].el}`,
      rows: canReportRows ? onWall.map((item) => rowOf(item, 'en')) : undefined,
      rowsEl: canReportRows ? onWall.map((item) => rowOf(item, 'el')) : undefined,
      total: missing.length || loading ? undefined : visible.length,
    },
  ]);
  // A post's like and save, offered to the assistant here as on /feed.
  const postsOnWall = onWall.flatMap((item) => (item.post ? [item.post] : []));
  const byAuthor = (list: FeedPost[]) => rowOptions(list, (p) => p.id, (p) => p.author?.displayName ?? 'Post');
  const react = async (postId: string | undefined, how: 'like' | 'save'): Promise<PageControlRunResult> => {
    const post = postsOnWall.find((p) => p.id === postId);
    if (!post) return { error: 'That post is not on the page.' };
    const ok = how === 'like' ? await reactions.like(post) : await reactions.save(post);
    return ok ? undefined : { error: 'The change could not be saved.' };
  };
  usePageControls([
    choiceControl('around_you_view', 'Around you: show', 'Γύρω σας: προβολή', [
      { value: 'for_you', en: 'For you', el: 'Για εσάς' },
      { value: 'network', en: 'My network', el: 'Το δίκτυό μου' },
      { value: 'orgs', en: 'Organisations', el: 'Φορείς' },
      { value: 'trending', en: 'Trending', el: 'Τάσεις' },
    ], tab, (v) => pickTab(v as FeedTab)),
    {
      id: 'show_all_around_you',
      labelEn: 'Show every entry around you',
      labelEl: 'Εμφάνιση όλων των καταχωρίσεων γύρω σας',
      writes: false,
      unavailableEn: more > 0 ? undefined : loading ? 'The feed is loading.' : missing.length ? 'Some entries could not be loaded.' : 'Every entry is already shown.',
      unavailableEl: more > 0 ? undefined : loading ? 'Η ροή φορτώνεται.' : missing.length ? 'Ορισμένες καταχωρίσεις δεν φορτώθηκαν.' : 'Εμφανίζονται ήδη όλες οι καταχωρίσεις.',
      run: () => setShown(visible.length),
    },
    { id: 'like_post', labelEn: 'Like post', labelEl: 'Μου αρέσει η ανάρτηση', writes: true, options: byAuthor(postsOnWall.filter((p) => !p.isLiked)), undo: (v) => ({ control: 'unlike_post', value: v }), run: (v) => react(v, 'like') },
    { id: 'unlike_post', labelEn: 'Unlike post', labelEl: 'Αναίρεση «μου αρέσει»', writes: true, options: byAuthor(postsOnWall.filter((p) => p.isLiked)), undo: (v) => ({ control: 'like_post', value: v }), run: (v) => react(v, 'like') },
    { id: 'save_post', labelEn: 'Save post', labelEl: 'Αποθήκευση ανάρτησης', writes: true, options: byAuthor(postsOnWall.filter((p) => !p.isBookmarked)), undo: (v) => ({ control: 'unsave_post', value: v }), run: (v) => react(v, 'save') },
    { id: 'unsave_post', labelEn: 'Remove post from saved', labelEl: 'Αφαίρεση από αποθηκευμένα', writes: true, options: byAuthor(postsOnWall.filter((p) => p.isBookmarked)), undo: (v) => ({ control: 'save_post', value: v }), run: (v) => react(v, 'save') },
    { id: 'react_entry', labelEn: 'React to an update, need, event or programme', labelEl: 'Αντίδραση σε ενημέρωση, ανάγκη, εκδήλωση ή πρόγραμμα', writes: true, options: entryOptions((s) => !s.reacted), undo: (v) => ({ control: 'unreact_entry', value: v }), run: (v) => answerEntry(v, 'react') },
    { id: 'unreact_entry', labelEn: 'Take back a reaction', labelEl: 'Αναίρεση αντίδρασης', writes: true, options: entryOptions((s) => s.reacted), undo: (v) => ({ control: 'react_entry', value: v }), run: (v) => answerEntry(v, 'react') },
    { id: 'save_entry', labelEn: 'Save an update, need, event or programme', labelEl: 'Αποθήκευση ενημέρωσης, ανάγκης, εκδήλωσης ή προγράμματος', writes: true, options: entryOptions((s) => !s.saved), undo: (v) => ({ control: 'unsave_entry', value: v }), run: (v) => answerEntry(v, 'save') },
    { id: 'unsave_entry', labelEn: 'Remove an entry from saved', labelEl: 'Αφαίρεση καταχώρισης από τα αποθηκευμένα', writes: true, options: entryOptions((s) => s.saved), undo: (v) => ({ control: 'save_entry', value: v }), run: (v) => answerEntry(v, 'save') },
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
    trending: {
      title: { en: 'Nothing is trending this week', el: 'Τίποτα σε τάση αυτή την εβδομάδα' },
      description: { en: 'The week’s most answered posts appear here.', el: 'Εδώ εμφανίζονται οι αναρτήσεις με τις περισσότερες απαντήσεις της εβδομάδας.' },
      href: '/feed',
      action: { en: 'Go to the feed', el: 'Στη Ροή' },
      illustration: undefined,
    },
  }[tab];

  return (
    <section ref={sectionRef} className="scroll-mt-24 space-y-3" aria-labelledby="home-around-you" data-home-feed="">
      <Tabs value={tab} onValueChange={(v) => pickTab(v as FeedTab)}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex min-w-0 items-center gap-2">
            <SectionSticker glyph="feed" />
            <h2 ref={headingRef} tabIndex={-1} id="home-around-you" className="card-title focus:outline-none"><BilingualText en="Around you" el="Γύρω σας" compact /></h2>
          </div>
          <TabsList className="order-last w-full sm:order-none sm:w-auto" aria-label={bilingualAria('Show', 'Προβολή')}>
            {(Object.keys(TABS) as FeedTab[]).map((value) => (
              <TabsTrigger key={value} value={value}><BilingualText en={TABS[value].en} el={TABS[value].el} compact /></TabsTrigger>
            ))}
          </TabsList>
          <SectionLink href="/feed" en="The whole feed" el="Όλη η ροή"  className="ms-auto" />
        </div>
      </Tabs>
      {/* Posts written since the wall was read: said, never pushed in. */}
      {arrived.length > 0 && tab !== 'orgs' ? (
        <div className="pointer-events-none sticky z-30 flex justify-center" style={{ top: `calc(var(--topbar-top, ${TOP_BANNER_STACK}) + 3.75rem)` }} data-feed-arrived="">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => void showArrived()}
            disabled={catchingUp}
            aria-busy={catchingUp || undefined}
            className="pointer-events-auto h-8 gap-1.5 rounded-full bg-card px-3.5 text-xs font-medium text-primary-accessible shadow-md hover:bg-card hover:text-primary-accessible"
            data-keep-icon=""
          >
            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
            <BilingualText
              en={`${arrived.length} new ${arrived.length === 1 ? 'post' : 'posts'}`}
              el={`${arrived.length} ${arrived.length === 1 ? 'νέα ανάρτηση' : 'νέες αναρτήσεις'}`}
              compact
            />
          </Button>
        </div>
      ) : null}
      {tab === 'for_you' ? lead : null}
      <div className="space-y-4" id={moreId} data-home-quiet="">
        {loading && curated.length === 0 ? (
          [0, 1, 2].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)
        ) : curated.length > 0 ? (
          curated.map((item, i) => {
            const entry = said.get(item.id);
            // The reader's own entries carry no say and no report.
            const own = Boolean(item.pinned || (item.post && myId && item.post.author?.id === myId));
            return (
              <div key={item.id} className="space-y-4">
                {i === earlierFrom ? (
                  // One thin line where what is new ends (docs §188).
                  <div className="flex items-center gap-3 pt-1" data-feed-since="">
                    <span className="h-px flex-1 bg-border" aria-hidden="true" />
                    <span className="shrink-0 text-xs text-muted-foreground">
                      <BilingualText en="From before your last visit" el="Πριν από την τελευταία σας επίσκεψη" compact />
                    </span>
                    <span className="h-px flex-1 bg-border" aria-hidden="true" />
                  </div>
                ) : null}
                {entry ? (
                  <FeedHiddenLine choice={entry.choice} busy={undoing === item.id} onUndo={() => void undo(entry)} />
                ) : (
                  <FeedCard
                    item={item}
                    wall={wall}
                    ownPost={Boolean(item.post && myId && item.post.author?.id === myId) || item.post?.author?.id === 'me'}
                    // Never a read of its own here: until the wall's read
                    // answers, and for what it did not return, no foot.
                    social={item.social ? socialRead.items[socialKey(item.social)] ?? null : undefined}
                    onSay={own ? undefined : (choice) => void choose(item, choice)}
                    onReport={item.post && !own ? () => setReporting({ id: item.post?.author.id ?? '', name: item.post?.author.displayName ?? item.title }) : undefined}
                  />
                )}
              </div>
            );
          })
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
      {/* More as the reader nears the end; the button stays for a keyboard
          and for a browser that cannot tell (docs §118, §188). */}
      {more > 0 || wallPosts.hasNextPage ? (
        <div ref={sentinel} className="flex justify-center pt-2">
          <Button
            variant="outline"
            size="sm"
            onClick={revealByHand}
            disabled={wallPosts.isFetchingNextPage}
            aria-busy={wallPosts.isFetchingNextPage || undefined}
            aria-controls={moreId}
            data-feed-more=""
          >
            {more > 0
              ? <BilingualText en={`Show ${Math.min(more, STEP)} more`} el={`Δείτε ${Math.min(more, STEP)} ακόμη`} compact />
              : wallPosts.isFetchingNextPage
                ? <BilingualText en="Loading…" el="Φόρτωση…" compact />
                : <BilingualText en="Show more" el="Δείτε περισσότερα" compact />}
          </Button>
        </div>
      ) : theEnd ? (
        // The wall ends here; the Feed carries on (docs §188).
        <div className="flex justify-center pt-2" data-feed-end="">
          <SectionLink href="/feed" en="Continue in the Feed" el="Συνέχεια στη Ροή" />
        </div>
      ) : null}
      {reporting ? (
        <ReportBlockModal
          open
          onOpenChange={(open) => { if (!open) setReporting(null); }}
          userId={reporting.id}
          userName={reporting.name}
          mode="report"
        />
      ) : null}
    </section>
  );
}
