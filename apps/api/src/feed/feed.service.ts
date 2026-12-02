import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { FeedPostType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/**
 * The `/feed` page's server.
 *
 * Until this module the web client called `/api/feed/personalized`,
 * `/preferences`, `/trending` and `/interaction` and nothing answered; posts
 * were kept only in the browser for the session. Posts live in `FeedPost`
 * (with `FeedLike`/`FeedBookmark`), settings in `FeedPreference`, hides in
 * `FeedHiddenPost`.
 *
 * Ranking is deliberately legible rather than engagement-maximising: recency
 * decays over the reader's own horizon, engagement is log-damped so one viral
 * post cannot bury everyone else, the reader's topics and network add a
 * bounded lift, and repeated authors are damped. Every post says why it is
 * there (`relevanceReasons`).
 */

export const CLIENT_POST_TYPES = ['update', 'milestone', 'question', 'announcement', 'achievement'] as const;
export type ClientPostType = (typeof CLIENT_POST_TYPES)[number];
// 'unhide' takes back a 'hide' (docs §188): the wall's undo.
const INTERACTIONS = ['view', 'like', 'comment', 'share', 'bookmark', 'hide', 'unhide'] as const;
type Interaction = (typeof INTERACTIONS)[number];
const PREFERENCE_ROLES = ['founder', 'cofounder', 'existing_founder', 'mentor', 'investor', 'angel_investor', 'service_provider', 'incubator_admin'] as const;

export const FEED_LIMITS = { content: 3000, window: 300, page: 50, topics: 20, topic: 40, trendingDays: 7, comment: 2000, media: 4, link: 2000, quiet: 200, dismissed: 500 } as const;

/** A member whose posts the reader asked to see less of sinks to a quarter of their score (docs §188). */
export const QUIET_FACTOR = 0.25;

/**
 * An entry on the wall the reader said is not for them (docs §188): its kind
 * and its id. Posts are hidden through `FeedHiddenPost` instead.
 */
export const DISMISS_KEY = /^(person|member|update|need|event|program):[\w.:-]{1,120}$/;

export interface FeedPreferences {
  topics: string[];
  roles: string[];
  contentTypes: ClientPostType[];
  interactionWeights: { likes: number; comments: number; shares: number; bookmarks: number };
  timeDecayHours: number;
  diversityBoost: number;
  /** Members the reader sees fewer posts from — never none (docs §188). */
  quietAuthors: string[];
  /** Wall entries the reader said are not for them, as `kind:id` (docs §188). */
  dismissed: string[];
}

export const DEFAULT_FEED_PREFERENCES: FeedPreferences = {
  topics: [],
  roles: [],
  contentTypes: [...CLIENT_POST_TYPES],
  interactionWeights: { likes: 1, comments: 1, shares: 1, bookmarks: 1 },
  timeDecayHours: 72,
  diversityBoost: 0.2,
  quietAuthors: [],
  dismissed: [],
};

const TO_CLIENT_TYPE: Record<FeedPostType, ClientPostType> = {
  text: 'update',
  announcement: 'announcement',
  milestone_share: 'milestone',
  workspace_update: 'update',
  question: 'question',
  poll: 'update',
  event_share: 'announcement',
  resource_share: 'update',
};
const FROM_CLIENT_TYPE: Record<ClientPostType, FeedPostType> = {
  update: 'text',
  milestone: 'milestone_share',
  question: 'question',
  announcement: 'announcement',
  achievement: 'milestone_share',
};

/** Hashtags in a post, lower-cased, in Greek or Latin script. */
export function hashtags(content: string): string[] {
  // Not after a letter, digit, slash or ampersand: `C#`, `x.co/#anchor` and `&#39;` are not tags.
  return [...new Set([...content.matchAll(/(?:^|[^\p{L}\p{N}_/&#])#([\p{L}\p{N}_-]{2,40})/gu)].map((m) => m[1].toLowerCase()))];
}

function clamp(n: unknown, lo: number, hi: number, fallback: number): number {
  return typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
}

/** Merges a stored or submitted object over the defaults, keeping only valid values. */
export function readPreferences(raw: unknown, base: FeedPreferences = DEFAULT_FEED_PREFERENCES): FeedPreferences {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const list = (v: unknown, ok: (s: string) => boolean, max: number) =>
    Array.isArray(v) ? [...new Set(v.filter((s): s is string => typeof s === 'string').map((s) => s.trim().toLowerCase().replace(/^#/, '')).filter(ok))].slice(0, max) : undefined;
  // Ids keep their case; when a list is full the newest are kept.
  const ids = (v: unknown, ok: (s: string) => boolean, max: number) =>
    Array.isArray(v) ? [...new Set(v.filter((s): s is string => typeof s === 'string').map((s) => s.trim()).filter(ok))].slice(-max) : undefined;
  const w = (r.interactionWeights && typeof r.interactionWeights === 'object' ? r.interactionWeights : {}) as Record<string, unknown>;
  const contentTypes = list(r.contentTypes, (s) => (CLIENT_POST_TYPES as readonly string[]).includes(s), CLIENT_POST_TYPES.length) as ClientPostType[] | undefined;
  return {
    topics: list(r.topics, (s) => s.length > 0 && s.length <= FEED_LIMITS.topic, FEED_LIMITS.topics) ?? base.topics,
    roles: list(r.roles, (s) => (PREFERENCE_ROLES as readonly string[]).includes(s), PREFERENCE_ROLES.length) ?? base.roles,
    contentTypes: contentTypes && contentTypes.length ? contentTypes : base.contentTypes,
    interactionWeights: {
      likes: clamp(w.likes, 0, 5, base.interactionWeights.likes),
      comments: clamp(w.comments, 0, 5, base.interactionWeights.comments),
      shares: clamp(w.shares, 0, 5, base.interactionWeights.shares),
      bookmarks: clamp(w.bookmarks, 0, 5, base.interactionWeights.bookmarks),
    },
    timeDecayHours: clamp(r.timeDecayHours, 6, 720, base.timeDecayHours),
    diversityBoost: clamp(r.diversityBoost, 0, 1, base.diversityBoost),
    quietAuthors: ids(r.quietAuthors, (s) => s.length > 0 && s.length <= 100, FEED_LIMITS.quiet) ?? base.quietAuthors ?? [],
    dismissed: ids(r.dismissed, (s) => DISMISS_KEY.test(s), FEED_LIMITS.dismissed) ?? base.dismissed ?? [],
  };
}

export interface RankInput {
  id: string;
  authorId: string;
  authorRole: string;
  createdAt: Date;
  likes: number;
  comments: number;
  shares: number;
  tags: string[];
  inNetwork: boolean;
  /** The reader follows the author one way (UserFollow), no accepted connection. */
  followed?: boolean;
  isPinned: boolean;
  /** The reader asked for fewer posts from this author (docs §188). */
  quiet?: boolean;
}

export interface Ranked {
  id: string;
  score: number;
  reasons: string[];
}

/**
 * Scores posts for one reader. Pure, so the ordering can be tested and
 * explained. `trending` ranks by recent engagement alone (the "Trending" tab).
 */
export function rankPosts(posts: RankInput[], prefs: FeedPreferences, now: number, mode: 'personal' | 'trending' = 'personal'): Ranked[] {
  const w = prefs.interactionWeights;
  const scored = posts.map((p) => {
    const ageHours = Math.max(0, (now - p.createdAt.getTime()) / 3_600_000);
    const engagement = Math.log1p(p.likes * w.likes + p.comments * w.comments * 2 + p.shares * w.shares * 3) / 5;
    const reasons: string[] = [];
    if (mode === 'trending') {
      const recentWindow = Math.exp(-ageHours / 72);
      if (engagement > 0.4) reasons.push('Popular this week');
      return { id: p.id, authorId: p.authorId, score: engagement * recentWindow * (p.quiet ? QUIET_FACTOR : 1), reasons };
    }
    const recency = Math.exp(-ageHours / prefs.timeDecayHours);
    const topicHits = p.tags.filter((t) => prefs.topics.includes(t));
    const topic = topicHits.length ? 0.15 : 0;
    const role = prefs.roles.includes(p.authorRole) ? 0.05 : 0;
    const network = p.inNetwork ? 0.1 : 0;
    const pinned = p.isPinned ? 0.2 : 0;
    if (p.isPinned) reasons.push('Pinned');
    if (p.inNetwork) reasons.push('From a connection');
    if (!p.inNetwork && p.followed) reasons.push('From someone you follow');
    if (topicHits.length) reasons.push(`Matches #${topicHits[0]}`);
    if (role) {
      const roleWords = p.authorRole.replace(/_/g, ' ');
      reasons.push(`From ${/^[aeiou]/i.test(roleWords) ? 'an' : 'a'} ${roleWords}`);
    }
    if (engagement > 0.4) reasons.push('Popular this week');
    if (!reasons.length) reasons.push('Recent');
    // Fewer, not none: a quiet author's post sinks, and still comes when
    // there is little else (docs §188).
    const quiet = p.quiet ? QUIET_FACTOR : 1;
    return { id: p.id, authorId: p.authorId, score: (recency * 0.5 + Math.min(engagement, 1) * 0.25 + topic + role + network + pinned) * quiet, reasons };
  });
  scored.sort((a, b) => b.score - a.score);
  // Diversity: each further post by an author already shown is damped.
  const seenAuthors = new Map<string, number>();
  const damped = scored.map((s) => {
    const n = seenAuthors.get(s.authorId) ?? 0;
    seenAuthors.set(s.authorId, n + 1);
    return { id: s.id, score: s.score * Math.pow(1 - prefs.diversityBoost, n), reasons: s.reasons };
  });
  return damped.sort((a, b) => b.score - a.score);
}

type PostRow = Prisma.FeedPostGetPayload<{
  include: {
    author: { select: { id: true; role: true; profile: { select: { displayName: true; avatarUrl: true; headline: true } } } };
    likes: { select: { id: true } };
    bookmarks: { select: { id: true } };
  };
}>;

const COMMENT_AUTHOR = { select: { id: true, role: true, profile: { select: { displayName: true, avatarUrl: true, headline: true } } } } as const;

type CommentRow = Prisma.FeedCommentGetPayload<{ include: { author: typeof COMMENT_AUTHOR } }>;

/** A comment as the client reads it (docs §188). */
function toClientComment(row: CommentRow) {
  return {
    id: row.id,
    postId: row.postId,
    author: {
      id: row.author.id,
      displayName: row.author.profile?.displayName ?? 'Member',
      avatarUrl: row.author.profile?.avatarUrl ?? undefined,
      headline: row.author.profile?.headline ?? undefined,
      role: row.author.role,
    },
    content: row.content,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * The web address a post carries (docs §188): http or https only, titled by
 * its host until a preview is fetched. Nothing else is taken from the input.
 */
export function readPostLink(value: unknown): { url: string; title: string } | null {
  const raw = typeof value === 'string'
    ? value
    : value && typeof value === 'object' && typeof (value as { url?: unknown }).url === 'string'
      ? (value as { url: string }).url
      : '';
  const text = raw.trim();
  if (!text) return null;
  if (text.length > FEED_LIMITS.link) throw new BadRequestException(`A link is at most ${FEED_LIMITS.link} characters`);
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new BadRequestException('The link is not a web address');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new BadRequestException('A link starts with http:// or https://');
  return { url: url.toString(), title: url.hostname.replace(/^www\./, '') };
}

/** The image addresses a post asks for, before they are checked against the author's uploads. */
export function readPostMedia(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new BadRequestException('mediaUrls is a list');
  const urls = [...new Set(value.filter((v): v is string => typeof v === 'string').map((v) => v.trim()).filter(Boolean))];
  if (urls.length > FEED_LIMITS.media) throw new BadRequestException(`A post carries at most ${FEED_LIMITS.media} images`);
  return urls;
}

function toClientPost(row: PostRow, ranked?: Ranked) {
  const link = row.linkPreview && typeof row.linkPreview === 'object' ? (row.linkPreview as { url?: string; title?: string; image?: string }) : null;
  return {
    id: row.id,
    author: {
      id: row.author.id,
      displayName: row.author.profile?.displayName ?? 'Member',
      avatarUrl: row.author.profile?.avatarUrl ?? undefined,
      headline: row.author.profile?.headline ?? undefined,
      role: row.author.role,
    },
    type: TO_CLIENT_TYPE[row.postType] ?? 'update',
    content: row.content,
    images: row.mediaUrls.length ? row.mediaUrls : undefined,
    link: link?.url ? { url: link.url, title: link.title ?? link.url, thumbnail: link.image } : undefined,
    likes: row.likeCount,
    comments: row.commentCount,
    shares: row.shareCount,
    isLiked: row.likes.length > 0,
    isBookmarked: row.bookmarks.length > 0,
    createdAt: row.createdAt.toISOString(),
    tags: hashtags(row.content),
    personalizationScore: ranked ? Math.round(ranked.score * 100) / 100 : undefined,
    relevanceReasons: ranked?.reasons,
  };
}

@Injectable()
export class FeedService {
  constructor(private readonly prisma: PrismaService) {}

  private include(viewerId: string) {
    return {
      author: { select: { id: true, role: true, profile: { select: { displayName: true, avatarUrl: true, headline: true } } } },
      likes: { where: { userId: viewerId }, select: { id: true } },
      bookmarks: { where: { userId: viewerId }, select: { id: true } },
    } as const;
  }

  private async networkIds(userId: string): Promise<string[]> {
    const rows = await this.prisma.connectionRequest.findMany({
      where: { status: 'accepted', OR: [{ requesterId: userId }, { receiverId: userId }] },
      select: { requesterId: true, receiverId: true },
    });
    return rows.map((r) => (r.requesterId === userId ? r.receiverId : r.requesterId));
  }

  /** People the reader follows one way (UserFollow) — never an accepted connection. */
  private async followedIds(userId: string): Promise<string[]> {
    const rows = await this.prisma.userFollow.findMany({
      where: { followerId: userId },
      select: { followingId: true },
    });
    return rows.map((r) => r.followingId);
  }

  /** What one reader may see: public posts, their network's connection posts, their own. */
  private visibleWhere(viewerId: string, network: string[]): Prisma.FeedPostWhereInput {
    return {
      isHidden: false,
      OR: [{ visibility: 'public' }, { visibility: 'connections_only', authorId: { in: network } }, { authorId: viewerId }],
    };
  }

  async getPreferences(userId: string): Promise<FeedPreferences> {
    const row = await this.prisma.feedPreference.findUnique({ where: { userId } });
    return readPreferences(row?.prefs);
  }

  async updatePreferences(userId: string, body: unknown): Promise<FeedPreferences> {
    const current = await this.getPreferences(userId);
    return this.savePreferences(userId, readPreferences(body, current));
  }

  private async savePreferences(userId: string, next: FeedPreferences): Promise<FeedPreferences> {
    await this.prisma.feedPreference.upsert({
      where: { userId },
      create: { userId, prefs: next as unknown as Prisma.InputJsonValue },
      update: { prefs: next as unknown as Prisma.InputJsonValue },
    });
    return next;
  }

  /**
   * Fewer posts from one member, or as many again (docs §188): their posts
   * sink in this reader's ranking, never vanish — "less", as the menu says.
   */
  async setQuietAuthor(userId: string, authorId: string, quiet: boolean): Promise<FeedPreferences> {
    const id = (authorId ?? '').trim();
    if (!id || id.length > 100) throw new BadRequestException('A member id is required');
    if (id === userId) throw new BadRequestException('Your own posts cannot be quietened');
    const current = await this.getPreferences(userId);
    const rest = current.quietAuthors.filter((a) => a !== id);
    return this.savePreferences(userId, { ...current, quietAuthors: quiet ? [...rest, id].slice(-FEED_LIMITS.quiet) : rest });
  }

  /**
   * A wall entry the reader said is not for them — a person, a new member,
   * a founder update, a need, an event or a programme — or its undo
   * (docs §188). Posts are hidden with the 'hide' interaction instead.
   */
  async setDismissed(userId: string, key: string, dismissed: boolean): Promise<FeedPreferences> {
    const k = (key ?? '').trim();
    if (!DISMISS_KEY.test(k)) throw new BadRequestException('An entry is kind:id — a person, member, update, need, event or programme');
    const current = await this.getPreferences(userId);
    const rest = current.dismissed.filter((d) => d !== k);
    return this.savePreferences(userId, { ...current, dismissed: dismissed ? [...rest, k].slice(-FEED_LIMITS.dismissed) : rest });
  }

  /**
   * `following` keeps the posts of the reader's network — accepted
   * connections and the people they follow: the Following tab asked for
   * exactly what All asked for and showed the same list (docs §88, §172).
   * A follow never widens visibility: `connections_only` posts still open to
   * accepted connections only.
   */
  async personalized(viewerId: string, query: { limit?: number; offset?: number; contentTypes?: string[]; topics?: string[]; refresh?: boolean; following?: boolean }, now = Date.now()) {
    const limit = Math.min(Math.max(query.limit ?? 20, 1), FEED_LIMITS.page);
    const offset = Math.max(query.offset ?? 0, 0);
    const [prefs, network, followed, hidden] = await Promise.all([
      this.getPreferences(viewerId),
      this.networkIds(viewerId),
      this.followedIds(viewerId),
      this.prisma.feedHiddenPost.findMany({ where: { userId: viewerId }, select: { postId: true } }),
    ]);
    const types = (query.contentTypes?.length ? query.contentTypes : prefs.contentTypes).filter((t): t is ClientPostType => (CLIENT_POST_TYPES as readonly string[]).includes(t));
    const postTypes = [...new Set(types.map((t) => FROM_CLIENT_TYPE[t]))];
    // Every stored type that reads as one of the requested client types.
    const storedTypes = (Object.keys(TO_CLIENT_TYPE) as FeedPostType[]).filter((t) => types.includes(TO_CLIENT_TYPE[t]) || postTypes.includes(t));
    const rows = await this.prisma.feedPost.findMany({
      where: {
        AND: [this.visibleWhere(viewerId, network), { postType: { in: storedTypes } }, { id: { notIn: hidden.map((h) => h.postId) } }],
      },
      include: this.include(viewerId),
      orderBy: { createdAt: 'desc' },
      take: FEED_LIMITS.window,
    });
    const topicFilter = (query.topics ?? []).map((t) => t.toLowerCase().replace(/^#/, ''));
    const networkSet = new Set(network);
    const followedSet = new Set(followed);
    const quietSet = new Set(prefs.quietAuthors);
    const tagged = topicFilter.length ? rows.filter((r) => hashtags(r.content).some((t) => topicFilter.includes(t))) : rows;
    const candidates = query.following ? tagged.filter((r) => networkSet.has(r.authorId) || followedSet.has(r.authorId)) : tagged;
    const ranked = rankPosts(
      candidates.map((r) => ({
        id: r.id,
        authorId: r.authorId,
        authorRole: r.author.role,
        createdAt: r.createdAt,
        likes: r.likeCount,
        comments: r.commentCount,
        shares: r.shareCount,
        tags: hashtags(r.content),
        inNetwork: networkSet.has(r.authorId),
        followed: followedSet.has(r.authorId),
        isPinned: r.isPinned,
        quiet: quietSet.has(r.authorId),
      })),
      prefs,
      now,
      query.refresh ? 'trending' : 'personal',
    );
    const byId = new Map(candidates.map((r) => [r.id, r]));
    const page = ranked.slice(offset, offset + limit);
    return {
      posts: page.map((r) => toClientPost(byId.get(r.id)!, r)),
      hasMore: offset + limit < ranked.length,
    };
  }

  async trending(limit = 10, now = Date.now()) {
    const take = Math.min(Math.max(limit, 1), 30);
    const day = 86_400_000;
    const since = new Date(now - 2 * FEED_LIMITS.trendingDays * day);
    const rows = await this.prisma.feedPost.findMany({
      where: { isHidden: false, visibility: 'public', createdAt: { gte: since } },
      select: { content: true, createdAt: true, likeCount: true, commentCount: true, shareCount: true },
      take: 2000,
    });
    const cut = now - FEED_LIMITS.trendingDays * day;
    const stats = new Map<string, { posts: number; engagement: number; previous: number }>();
    for (const r of rows) {
      for (const tag of hashtags(r.content)) {
        const s = stats.get(tag) ?? { posts: 0, engagement: 0, previous: 0 };
        if (r.createdAt.getTime() >= cut) {
          s.posts += 1;
          s.engagement += r.likeCount + r.commentCount + r.shareCount;
        } else {
          s.previous += 1;
        }
        stats.set(tag, s);
      }
    }
    const topics = [...stats.entries()]
      .filter(([, s]) => s.posts > 0)
      .map(([tag, s]) => ({ tag, posts: s.posts, engagement: s.engagement, growth: Math.round(((s.posts - s.previous) / Math.max(s.previous, 1)) * 100) }))
      .sort((a, b) => b.posts + b.engagement / 10 - (a.posts + a.engagement / 10))
      .slice(0, take);
    return { topics };
  }

  async createPost(authorId: string, body: unknown) {
    const b = (body ?? {}) as Record<string, unknown>;
    const content = typeof b.content === 'string' ? b.content.trim() : '';
    if (!content) throw new BadRequestException('A post needs some text');
    if (content.length > FEED_LIMITS.content) throw new BadRequestException(`A post is at most ${FEED_LIMITS.content} characters`);
    const type = (CLIENT_POST_TYPES as readonly unknown[]).includes(b.type) ? (b.type as ClientPostType) : 'update';
    // A link and up to four images (docs §188). An image must be one the
    // author uploaded as a post image: never an address from elsewhere.
    const link = readPostLink(b.link);
    const mediaUrls = readPostMedia(b.mediaUrls);
    if (mediaUrls.length) {
      const owned = await this.prisma.upload.findMany({ where: { userId: authorId, kind: 'feed_media', url: { in: mediaUrls } }, select: { url: true } });
      if (owned.length !== mediaUrls.length) throw new BadRequestException('An image must be one you uploaded for this post');
    }
    const row = await this.prisma.feedPost.create({
      data: { authorId, content, postType: FROM_CLIENT_TYPE[type], visibility: 'public', mediaUrls, ...(link ? { linkPreview: link } : {}) },
      include: this.include(authorId),
    });
    return { post: { ...toClientPost(row), type }, stored: true };
  }

  /** The conversation under a post the reader can see, oldest first (docs §188). */
  async listComments(viewerId: string, postId: string) {
    await this.assertVisible(viewerId, postId);
    const rows = await this.prisma.feedComment.findMany({
      where: { postId, isHidden: false },
      orderBy: { createdAt: 'asc' },
      take: FEED_LIMITS.page,
      include: { author: COMMENT_AUTHOR },
    });
    return { comments: rows.map(toClientComment) };
  }

  /** A comment on a post the reader can see; the post's count moves with it. */
  async addComment(authorId: string, postId: string, body: unknown) {
    const b = (body ?? {}) as Record<string, unknown>;
    const content = typeof b.content === 'string' ? b.content.trim() : '';
    if (!content) throw new BadRequestException('A comment needs some text');
    if (content.length > FEED_LIMITS.comment) throw new BadRequestException(`A comment is at most ${FEED_LIMITS.comment} characters`);
    await this.assertVisible(authorId, postId);
    const results = await this.prisma.$transaction([
      this.prisma.feedComment.create({ data: { postId, authorId, content }, include: { author: COMMENT_AUTHOR } }),
      this.prisma.feedPost.update({ where: { id: postId }, data: { commentCount: { increment: 1 } } }),
    ]);
    const created = (await results[0]) as CommentRow;
    return { comment: toClientComment(created) };
  }

  private async assertVisible(viewerId: string, postId: string) {
    const network = await this.networkIds(viewerId);
    const post = await this.prisma.feedPost.findFirst({ where: { AND: [{ id: postId }, this.visibleWhere(viewerId, network)] }, select: { id: true } });
    if (!post) throw new NotFoundException('Post not found');
  }

  async interact(userId: string, body: unknown) {
    const b = (body ?? {}) as Record<string, unknown>;
    const postId = typeof b.postId === 'string' ? b.postId : '';
    const interaction = (INTERACTIONS as readonly unknown[]).includes(b.interaction) ? (b.interaction as Interaction) : null;
    if (!postId || !interaction) throw new BadRequestException('postId and a known interaction are required');
    const network = await this.networkIds(userId);
    const post = await this.prisma.feedPost.findFirst({ where: { AND: [{ id: postId }, this.visibleWhere(userId, network)] }, select: { id: true } });
    if (!post) throw new NotFoundException('Post not found');

    if (interaction === 'like') {
      const existing = await this.prisma.feedLike.findUnique({ where: { postId_userId: { postId, userId } } });
      if (existing) {
        await this.prisma.$transaction([
          this.prisma.feedLike.delete({ where: { id: existing.id } }),
          this.prisma.feedPost.update({ where: { id: postId }, data: { likeCount: { decrement: 1 } } }),
        ]);
        return { ok: true, liked: false };
      }
      await this.prisma.$transaction([
        this.prisma.feedLike.create({ data: { postId, userId } }),
        this.prisma.feedPost.update({ where: { id: postId }, data: { likeCount: { increment: 1 } } }),
      ]);
      return { ok: true, liked: true };
    }
    if (interaction === 'bookmark') {
      const existing = await this.prisma.feedBookmark.findUnique({ where: { postId_userId: { postId, userId } } });
      if (existing) {
        await this.prisma.feedBookmark.delete({ where: { id: existing.id } });
        return { ok: true, bookmarked: false };
      }
      await this.prisma.feedBookmark.create({ data: { postId, userId } });
      return { ok: true, bookmarked: true };
    }
    if (interaction === 'share') {
      await this.prisma.feedPost.update({ where: { id: postId }, data: { shareCount: { increment: 1 } } });
      return { ok: true };
    }
    if (interaction === 'view') {
      await this.prisma.feedPost.update({ where: { id: postId }, data: { viewCount: { increment: 1 } } });
      return { ok: true };
    }
    if (interaction === 'hide') {
      await this.prisma.feedHiddenPost.upsert({ where: { userId_postId: { userId, postId } }, create: { userId, postId }, update: {} });
      return { ok: true, hidden: true };
    }
    if (interaction === 'unhide') {
      await this.prisma.feedHiddenPost.deleteMany({ where: { userId, postId } });
      return { ok: true, hidden: false };
    }
    // 'comment' is counted where comments are written; recording it here changes nothing.
    return { ok: true };
  }
}
