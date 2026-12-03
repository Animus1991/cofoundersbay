import type { FeedPost } from '@/lib/api';
import type { SocialSubject } from '@/lib/social';

/**
 * The curated feed's order (docs §116, §173). Every source is already real: an
 * update, a person, a need, an event, a programme, a post. What the page adds
 * is the mix, so that one busy source does not fill the screen — and the tab
 * picks: everything, the reader's network, or what organisations publish.
 */
export type FeedKind = 'update' | 'member' | 'need' | 'event' | 'person' | 'program' | 'post';

/** The same four tabs as /feed (docs §190). */
export type FeedTab = 'for_you' | 'network' | 'orgs' | 'trending';

/**
 * The one thing a wall card lets the reader do where they are (docs §188):
 * go to an event, show interest in a need, connect with a person, apply to a
 * programme. A post's verbs are its reactions instead.
 */
export type FeedAct =
  | { kind: 'rsvp'; eventId: string; going: boolean }
  | { kind: 'interest'; cardId: string; sent: boolean }
  | { kind: 'connect'; userId: string }
  | { kind: 'apply'; programId: string; applied: boolean };

export type FeedItem = {
  id: string;
  kind: FeedKind;
  /** Orders entries of one kind, newest or best first. */
  at: number;
  /** Why this is here, in a few words: the line above the title. */
  why: { en: string; el: string };
  title: string;
  /** Who or what: a name, a place, a date. */
  subtitle?: string;
  /** A place, in a node of its own after the subtitle, so the reader's
   * language can name it («Στέγη, Αθήνα», docs §173). */
  place?: string;
  body?: string;
  mark: { name: string; src?: string | null; square?: boolean };
  image?: string | null;
  href: string;
  action: { en: string; el: string };
  /** An instant to show as "2 hours ago"; a coming event says its date in `subtitle` instead. */
  when?: string | null;
  /** Linked to the reader — by a connection or someone they follow (the My network tab). */
  network?: boolean;
  /** From an organisation — a programme, an event, an org's post (the Organisations tab). */
  org?: boolean;
  /** What the reader just posted: it leads the wall until the next read returns it. */
  pinned?: boolean;
  /** The member behind the entry: whom "Less from this member" means (docs §188). */
  authorId?: string;
  /** `kind:id`, what "Not interested" keeps; a post is hidden instead (docs §188). */
  dismissKey?: string;
  /** The post itself: its reactions, pictures, link and comments (docs §188). */
  post?: FeedPost;
  /** The one thing to do from the card (docs §188). */
  act?: FeedAct;
  /** How many have answered — «23 θα έρθουν», «4 ενδιαφέρονται» (docs §188). */
  proof?: { en: string; el: string };
  /** The reader asked for less from this member: last of its kind (docs §188). */
  quiet?: boolean;
  /** What its reactions and comments are about, when it is not a post (docs §189). */
  social?: SocialSubject;
  /** Its place in the week's most answered posts: the Trending tab (docs §190). */
  trend?: number;
};

export type AuthorRelation = 'self' | 'connection' | 'following' | 'community';

/** Who wrote it, for the reader: the reader first, then their network. */
export function authorRelation(
  authorId: string | null | undefined,
  ctx: { myId?: string | null; connected: (userId: string) => boolean; followed: ReadonlySet<string> },
): AuthorRelation {
  if (!authorId) return 'community';
  if (ctx.myId && authorId === ctx.myId) return 'self';
  if (ctx.connected(authorId)) return 'connection';
  if (ctx.followed.has(authorId)) return 'following';
  return 'community';
}

/** What the tab keeps: the network's entries, organisations', or everything. */
export function filterFeed(items: readonly FeedItem[], tab: FeedTab): FeedItem[] {
  if (tab === 'network') return items.filter((item) => item.network);
  if (tab === 'orgs') return items.filter((item) => item.org);
  // The week's most answered posts, in the order the server ranked them.
  if (tab === 'trending') return items.filter((item) => typeof item.trend === 'number').sort((a, b) => (a.trend ?? 0) - (b.trend ?? 0));
  return [...items];
}

/** The turn each kind takes: what founders say first, then who joined, what is open. */
const ROTATION: FeedKind[] = ['update', 'member', 'need', 'event', 'person', 'program', 'post'];

/**
 * One of each kind in turn, the best of each first. Not by date across kinds:
 * a suggested person has no date to compare with a founder's update, and the
 * kinds that have one would always bury the kinds that do not. What the
 * reader just posted leads, before the mix — it counts toward the limit.
 */
export function curateFeed(items: readonly FeedItem[], limit = 12): FeedItem[] {
  const pinned = items.filter((item) => item.pinned).sort((a, b) => b.at - a.at).slice(0, limit);
  const rest = items.filter((item) => !item.pinned);
  // A member the reader asked to see less of comes last of their kind (docs §188).
  const queues = ROTATION.map((kind) => rest.filter((item) => item.kind === kind).sort((a, b) => Number(Boolean(a.quiet)) - Number(Boolean(b.quiet)) || b.at - a.at));
  const picked: FeedItem[] = [...pinned];
  while (picked.length < limit && queues.some((queue) => queue.length > 0)) {
    for (const queue of queues) {
      const next = queue.shift();
      if (next && picked.length < limit) picked.push(next);
    }
  }
  return picked;
}

/** Arrived after the reader's last visit: what they wrote now, or anything dated since. */
function arrivedSince(item: FeedItem, lastVisitMs: number): boolean {
  if (item.pinned) return true;
  const at = item.when ? Date.parse(item.when) : Number.NaN;
  return Number.isFinite(at) && at > lastVisitMs;
}

/**
 * What arrived since the reader's last visit first, then the rest, each part
 * in the usual turn of kinds (docs §188). `earlierFrom` is the index where
 * the entries from before that visit start, when the page shows both — the
 * wall draws its one thin line there. A first visit, or a day when nothing
 * (or everything) is new, has no line.
 */
export function curateSinceVisit(items: readonly FeedItem[], limit: number, lastVisitMs: number | null): { items: FeedItem[]; earlierFrom: number | null } {
  if (lastVisitMs === null) return { items: curateFeed(items, limit), earlierFrom: null };
  const fresh = items.filter((item) => arrivedSince(item, lastVisitMs));
  const earlier = items.filter((item) => !arrivedSince(item, lastVisitMs));
  if (fresh.length === 0 || earlier.length === 0) return { items: curateFeed(items, limit), earlierFrom: null };
  const first = curateFeed(fresh, limit);
  const rest = curateFeed(earlier, Math.max(0, limit - first.length));
  return { items: [...first, ...rest], earlierFrom: rest.length > 0 ? first.length : null };
}
