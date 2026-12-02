/**
 * The curated feed's order (docs §116, §173). Every source is already real: an
 * update, a person, a need, an event, a programme, a post. What the page adds
 * is the mix, so that one busy source does not fill the screen — and the tab
 * picks: everything, the reader's network, or what organisations publish.
 */
export type FeedKind = 'update' | 'member' | 'need' | 'event' | 'person' | 'program' | 'post';

export type FeedTab = 'for_you' | 'network' | 'orgs';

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
  const queues = ROTATION.map((kind) => rest.filter((item) => item.kind === kind).sort((a, b) => b.at - a.at));
  const picked: FeedItem[] = [...pinned];
  while (picked.length < limit && queues.some((queue) => queue.length > 0)) {
    for (const queue of queues) {
      const next = queue.shift();
      if (next && picked.length < limit) picked.push(next);
    }
  }
  return picked;
}
