import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { feedVisibleWhere, readerScope, type FeedReaderScope } from '../feed/feed-visibility';
import {
  GROUPED_VERB,
  SOCIAL_LIMITS,
  commentWord,
  groupedTitle,
  reactionWord,
  readMentions,
  readSubjectKey,
  snippet,
  subjectKey,
  subjectLink,
  type CommentWord,
  type GroupedType,
  type ReactionWord,
  type SocialKindName,
} from './social.kinds';

/**
 * The one social layer under everything the wall shows (docs §189): a
 * reaction, a conversation with replies, a save and an honest view, the
 * same for a post, a founder's update, a need, an event, a programme and a
 * group post. Before it only posts could be answered; updates could not be
 * answered at all, and group posts kept their own conversation.
 *
 * Each kind keeps its own reactions where they already lived — posts in
 * `FeedLike` (their count feeds the ranking), group posts in
 * `GroupPostReaction` (their page keeps its emoji) — and everything else is
 * here: `SocialReaction`, `SocialComment` (all kinds, posts' and group
 * posts' comments copied in), `SocialSave`, `SocialView`. Every read and
 * write first asks whether this reader may see the thing at all, and an
 * answer tells its author — grouped, so twelve likes are one line.
 */

const PERSON = { select: { id: true, role: true, profile: { select: { displayName: true, avatarUrl: true, headline: true } } } } as const;
type PersonRow = { id: string; role: string; profile: { displayName: string | null; avatarUrl: string | null; headline: string | null } | null };

function person(p: PersonRow | null | undefined) {
  return {
    id: p?.id ?? '',
    displayName: p?.profile?.displayName ?? 'Member',
    avatarUrl: p?.profile?.avatarUrl ?? null,
    headline: p?.profile?.headline ?? null,
    role: p?.role ?? null,
  };
}

/** One thing that can be answered, as this reader may see it. */
export type Subject = {
  kind: SocialKindName;
  id: string;
  /** Whom an answer notifies; null when nobody owns it. */
  authorId: string | null;
  title: string;
  link: string;
  word: ReactionWord;
  commentWord: CommentWord;
  /** False where reading is open but answering is for members (a public group's post). */
  canWrite: boolean;
  /** Who it is from, for the Saved page. */
  from: { name: string; avatarUrl: string | null; square: boolean };
};

export type SocialSummary = {
  reactions: number;
  reacted: boolean;
  comments: number;
  saved: boolean;
  word: ReactionWord;
  commentWord: CommentWord;
  /** Only its author is told how many saw it; null for everyone else. */
  views: number | null;
  mine: boolean;
};

type CommentRow = Prisma.SocialCommentGetPayload<{ include: { author: typeof PERSON; likes: { select: { id: true } } } }>;

/** A comment as the web reads it; a top-level one carries its replies. */
export type ClientComment = {
  id: string;
  parentId: string | null;
  author: ReturnType<typeof person>;
  content: string;
  createdAt: string;
  editedAt: string | null;
  likes: number;
  liked: boolean;
  hidden: boolean;
  mine: boolean;
  replies: ClientComment[];
};

const DAY = 86_400_000;

function readContent(body: unknown): string {
  const b = (body ?? {}) as Record<string, unknown>;
  const content = typeof b.content === 'string' ? b.content.trim() : '';
  if (!content) throw new BadRequestException('A comment needs some text');
  if (content.length > SOCIAL_LIMITS.comment) throw new BadRequestException(`A comment is at most ${SOCIAL_LIMITS.comment} characters`);
  return content;
}

@Injectable()
export class SocialService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  // ── What may be answered ──────────────────────────────────────────────────

  /** The subjects among `keys` this reader may see, by `kind:id`. */
  async subjects(viewerId: string, keys: ReadonlyArray<{ kind: SocialKindName; id: string }>): Promise<Map<string, Subject>> {
    const out = new Map<string, Subject>();
    const byKind = new Map<SocialKindName, string[]>();
    for (const k of keys) {
      const ids = byKind.get(k.kind) ?? [];
      if (!ids.includes(k.id)) ids.push(k.id);
      byKind.set(k.kind, ids);
    }
    let scope: FeedReaderScope | null = null;
    const put = (s: Omit<Subject, 'link'> & { groupId?: string | null }) => {
      const { groupId, ...rest } = s;
      out.set(subjectKey(s.kind, s.id), { ...rest, link: subjectLink(s.kind, s.id, { groupId }) });
    };

    for (const [kind, ids] of byKind) {
      if (!ids.length) continue;
      if (kind === 'post') {
        scope ??= await readerScope(this.prisma, viewerId);
        const rows = await this.prisma.feedPost.findMany({
          where: { AND: [{ id: { in: ids } }, feedVisibleWhere(scope)] },
          select: { id: true, authorId: true, content: true, postType: true, author: PERSON },
        });
        for (const r of rows) {
          put({
            kind, id: r.id, authorId: r.authorId, title: snippet(r.content, 90),
            word: reactionWord('post', { postType: r.postType }), commentWord: commentWord('post', r.postType), canWrite: true,
            from: { name: person(r.author).displayName, avatarUrl: person(r.author).avatarUrl, square: false },
          });
        }
      } else if (kind === 'update') {
        const rows = await this.prisma.founderUpdate.findMany({
          where: { id: { in: ids } },
          select: { id: true, authorId: true, title: true, visibility: true, milestoneId: true, author: PERSON },
        });
        const closed = rows.filter((r) => r.authorId !== viewerId && r.visibility !== 'public').map((r) => r.authorId);
        const follows = closed.length
          ? new Set((await this.prisma.userFollow.findMany({ where: { followerId: viewerId, followingId: { in: closed } }, select: { followingId: true } })).map((f) => f.followingId))
          : new Set<string>();
        for (const r of rows) {
          if (r.authorId !== viewerId && r.visibility !== 'public' && !follows.has(r.authorId)) continue;
          put({
            kind, id: r.id, authorId: r.authorId, title: r.title,
            word: reactionWord('update', { milestone: Boolean(r.milestoneId) }), commentWord: 'like', canWrite: true,
            from: { name: person(r.author).displayName, avatarUrl: person(r.author).avatarUrl, square: false },
          });
        }
      } else if (kind === 'need') {
        const rows = await this.prisma.commitmentCard.findMany({ where: { id: { in: ids } }, select: { id: true, ownerId: true, title: true, owner: PERSON } });
        for (const r of rows) {
          put({
            kind, id: r.id, authorId: r.ownerId, title: r.title, word: 'like', commentWord: 'like', canWrite: true,
            from: { name: person(r.owner).displayName, avatarUrl: person(r.owner).avatarUrl, square: false },
          });
        }
      } else if (kind === 'event') {
        const rows = await this.prisma.event.findMany({ where: { id: { in: ids } }, select: { id: true, creatorId: true, title: true, creator: PERSON } });
        for (const r of rows) {
          put({
            kind, id: r.id, authorId: r.creatorId, title: r.title, word: 'like', commentWord: 'like', canWrite: true,
            from: { name: person(r.creator).displayName, avatarUrl: person(r.creator).avatarUrl, square: false },
          });
        }
      } else if (kind === 'program') {
        const rows = await this.prisma.program.findMany({
          where: { id: { in: ids }, OR: [{ isPublic: true, status: { not: 'draft' } }, { createdById: viewerId }] },
          select: { id: true, createdById: true, name: true, organization: { select: { name: true, logoUrl: true } } },
        });
        for (const r of rows) {
          put({
            kind, id: r.id, authorId: r.createdById, title: r.name, word: 'like', commentWord: 'like', canWrite: true,
            from: { name: r.organization?.name ?? r.name, avatarUrl: r.organization?.logoUrl ?? null, square: true },
          });
        }
      } else if (kind === 'group_post') {
        const rows = await this.prisma.groupPost.findMany({
          where: { id: { in: ids }, deletedAt: null },
          select: { id: true, authorId: true, content: true, groupId: true, group: { select: { privacy: true } }, author: PERSON },
        });
        const member = rows.length
          ? new Set((await this.prisma.groupMember.findMany({ where: { userId: viewerId, groupId: { in: rows.map((r) => r.groupId) } }, select: { groupId: true } })).map((m) => m.groupId))
          : new Set<string>();
        for (const r of rows) {
          const isMember = member.has(r.groupId);
          if (r.group.privacy !== 'public' && !isMember) continue;
          put({
            kind, id: r.id, authorId: r.authorId, title: snippet(r.content, 90), word: 'like', commentWord: 'like', canWrite: isMember,
            groupId: r.groupId,
            from: { name: person(r.author).displayName, avatarUrl: person(r.author).avatarUrl, square: false },
          });
        }
      }
    }
    return out;
  }

  async subject(viewerId: string, kind: SocialKindName, id: string): Promise<Subject> {
    const found = (await this.subjects(viewerId, [{ kind, id }])).get(subjectKey(kind, id));
    if (!found) throw new NotFoundException('Not found');
    return found;
  }

  private async writable(viewerId: string, kind: SocialKindName, id: string): Promise<Subject> {
    const s = await this.subject(viewerId, kind, id);
    if (!s.canWrite) throw new ForbiddenException('Join the group to answer here');
    return s;
  }

  // ── Counts for a page of things ──────────────────────────────────────────

  /** Reactions, comments, saves and — to its author — views, for up to 80 things at once. */
  async summary(viewerId: string, rawKeys: readonly string[]): Promise<{ items: Record<string, SocialSummary> }> {
    const keys = [...new Set(rawKeys)].map(readSubjectKey).filter((k): k is NonNullable<typeof k> => Boolean(k)).slice(0, SOCIAL_LIMITS.summary);
    const subjects = await this.subjects(viewerId, keys);
    const items: Record<string, SocialSummary> = {};
    const byKind = new Map<SocialKindName, Subject[]>();
    for (const s of subjects.values()) byKind.set(s.kind, [...(byKind.get(s.kind) ?? []), s]);

    for (const [kind, list] of byKind) {
      const ids = list.map((s) => s.id);
      const own = list.filter((s) => s.authorId === viewerId).map((s) => s.id);
      const [reactions, reacted, comments, saved, views] = await Promise.all([
        this.reactionCounts(kind, ids),
        this.reactedBy(viewerId, kind, ids),
        this.prisma.socialComment.groupBy({ by: ['subjectId'], where: { kind, subjectId: { in: ids }, hiddenAt: null, removedAt: null }, _count: { _all: true } }),
        this.savedBy(viewerId, kind, ids),
        own.length ? this.prisma.socialView.groupBy({ by: ['subjectId'], where: { kind, subjectId: { in: own } }, _count: { _all: true } }) : Promise.resolve([]),
      ]);
      const commentsOf = new Map(comments.map((c) => [c.subjectId, c._count._all]));
      const viewsOf = new Map((views as Array<{ subjectId: string; _count: { _all: number } }>).map((v) => [v.subjectId, v._count._all]));
      for (const s of list) {
        const mine = s.authorId === viewerId;
        items[subjectKey(kind, s.id)] = {
          reactions: reactions.get(s.id) ?? 0,
          reacted: reacted.has(s.id),
          comments: commentsOf.get(s.id) ?? 0,
          saved: saved.has(s.id),
          word: s.word,
          commentWord: s.commentWord,
          views: mine ? viewsOf.get(s.id) ?? 0 : null,
          mine,
        };
      }
    }
    return { items };
  }

  private async reactionCounts(kind: SocialKindName, ids: string[]): Promise<Map<string, number>> {
    if (!ids.length) return new Map();
    if (kind === 'post') {
      const rows = await this.prisma.feedPost.findMany({ where: { id: { in: ids } }, select: { id: true, likeCount: true } });
      return new Map(rows.map((r) => [r.id, Math.max(0, r.likeCount)]));
    }
    if (kind === 'group_post') {
      const rows = await this.prisma.groupPostReaction.groupBy({ by: ['postId'], where: { postId: { in: ids } }, _count: { _all: true } });
      return new Map(rows.map((r) => [r.postId, r._count._all]));
    }
    const rows = await this.prisma.socialReaction.groupBy({ by: ['subjectId'], where: { kind, subjectId: { in: ids } }, _count: { _all: true } });
    return new Map(rows.map((r) => [r.subjectId, r._count._all]));
  }

  private async reactedBy(userId: string, kind: SocialKindName, ids: string[]): Promise<Set<string>> {
    if (!ids.length) return new Set();
    if (kind === 'post') return new Set((await this.prisma.feedLike.findMany({ where: { userId, postId: { in: ids } }, select: { postId: true } })).map((r) => r.postId));
    if (kind === 'group_post') return new Set((await this.prisma.groupPostReaction.findMany({ where: { userId, postId: { in: ids } }, select: { postId: true } })).map((r) => r.postId));
    return new Set((await this.prisma.socialReaction.findMany({ where: { kind, userId, subjectId: { in: ids } }, select: { subjectId: true } })).map((r) => r.subjectId));
  }

  private async savedBy(userId: string, kind: SocialKindName, ids: string[]): Promise<Set<string>> {
    if (!ids.length) return new Set();
    if (kind === 'post') return new Set((await this.prisma.feedBookmark.findMany({ where: { userId, postId: { in: ids } }, select: { postId: true } })).map((r) => r.postId));
    return new Set((await this.prisma.socialSave.findMany({ where: { kind, userId, subjectId: { in: ids } }, select: { subjectId: true } })).map((r) => r.subjectId));
  }

  // ── Reactions ─────────────────────────────────────────────────────────────

  /** The kind's one word, on or off; its author hears of an on. */
  async react(viewerId: string, kind: SocialKindName, id: string): Promise<{ reacted: boolean; reactions: number; word: ReactionWord }> {
    const s = await this.writable(viewerId, kind, id);
    let reacted: boolean;
    if (kind === 'post') {
      const existing = await this.prisma.feedLike.findUnique({ where: { postId_userId: { postId: id, userId: viewerId } } });
      if (existing) {
        await this.prisma.$transaction([
          this.prisma.feedLike.delete({ where: { id: existing.id } }),
          this.prisma.feedPost.update({ where: { id }, data: { likeCount: { decrement: 1 } } }),
        ]);
      } else {
        await this.prisma.$transaction([
          this.prisma.feedLike.create({ data: { postId: id, userId: viewerId } }),
          this.prisma.feedPost.update({ where: { id }, data: { likeCount: { increment: 1 } } }),
        ]);
      }
      reacted = !existing;
    } else if (kind === 'group_post') {
      // Any emoji the reader left on the group's page counts as theirs; the
      // wall's word is 👍 there.
      const existing = await this.prisma.groupPostReaction.findFirst({ where: { postId: id, userId: viewerId } });
      if (existing) await this.prisma.groupPostReaction.delete({ where: { id: existing.id } });
      else await this.prisma.groupPostReaction.create({ data: { postId: id, userId: viewerId, emoji: '👍' } });
      reacted = !existing;
    } else {
      const where = { kind_subjectId_userId: { kind, subjectId: id, userId: viewerId } } as const;
      const existing = await this.prisma.socialReaction.findUnique({ where });
      if (existing) await this.prisma.socialReaction.delete({ where });
      else await this.prisma.socialReaction.create({ data: { kind, subjectId: id, userId: viewerId } });
      reacted = !existing;
    }
    const reactions = (await this.reactionCounts(kind, [id])).get(id) ?? 0;
    if (reacted) await this.notifyGrouped('feed_reaction', s.authorId, viewerId, s, s.title).catch(() => undefined);
    return { reacted, reactions, word: s.word };
  }

  /** Who reacted, newest first. */
  async reactors(viewerId: string, kind: SocialKindName, id: string) {
    await this.subject(viewerId, kind, id);
    const take = SOCIAL_LIMITS.reactors;
    if (kind === 'post') {
      const [rows, total] = await Promise.all([
        this.prisma.feedLike.findMany({ where: { postId: id }, orderBy: { createdAt: 'desc' }, take, include: { user: PERSON } }),
        this.prisma.feedLike.count({ where: { postId: id } }),
      ]);
      return { people: rows.map((r) => person(r.user as PersonRow)), total };
    }
    if (kind === 'group_post') {
      const [rows, total] = await Promise.all([
        this.prisma.groupPostReaction.findMany({ where: { postId: id }, orderBy: { createdAt: 'desc' }, take, include: { user: PERSON } }),
        this.prisma.groupPostReaction.count({ where: { postId: id } }),
      ]);
      return { people: rows.map((r) => person(r.user as PersonRow)), total };
    }
    const [rows, total] = await Promise.all([
      this.prisma.socialReaction.findMany({ where: { kind, subjectId: id }, orderBy: { createdAt: 'desc' }, take, include: { user: PERSON } }),
      this.prisma.socialReaction.count({ where: { kind, subjectId: id } }),
    ]);
    return { people: rows.map((r) => person(r.user as PersonRow)), total };
  }

  // ── The conversation ──────────────────────────────────────────────────────

  private commentInclude(viewerId: string) {
    return { author: PERSON, likes: { where: { userId: viewerId }, select: { id: true } } } as const;
  }

  private shapeComment(row: CommentRow, viewerId: string, replies: CommentRow[] = []): ClientComment {
    return {
      id: row.id,
      parentId: row.parentId,
      author: person(row.author as PersonRow),
      content: row.content,
      createdAt: row.createdAt.toISOString(),
      editedAt: row.editedAt ? row.editedAt.toISOString() : null,
      likes: Math.max(0, row.likeCount),
      liked: row.likes.length > 0,
      hidden: Boolean(row.hiddenAt),
      mine: row.authorId === viewerId,
      replies: replies.map((r) => this.shapeComment(r, viewerId)),
    };
  }

  /**
   * The conversation, oldest first, thirty top-level comments at a time with
   * every reply under them. A comment its subject's author hid is shown to
   * that author and to whoever wrote it, marked; nobody else sees it.
   */
  async comments(viewerId: string, kind: SocialKindName, id: string, query: { after?: string } = {}) {
    const s = await this.subject(viewerId, kind, id);
    const moderator = s.authorId === viewerId;
    const visible: Prisma.SocialCommentWhereInput = moderator
      ? { kind, subjectId: id, removedAt: null }
      : { kind, subjectId: id, removedAt: null, OR: [{ hiddenAt: null }, { authorId: viewerId }] };
    let after: Prisma.SocialCommentWhereInput = {};
    if (query.after) {
      const from = await this.prisma.socialComment.findUnique({ where: { id: query.after }, select: { id: true, createdAt: true } });
      if (from) after = { OR: [{ createdAt: { gt: from.createdAt } }, { createdAt: from.createdAt, id: { gt: from.id } }] };
    }
    const include = this.commentInclude(viewerId);
    const tops = (await this.prisma.socialComment.findMany({
      where: { AND: [visible, { parentId: null }, after] },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: SOCIAL_LIMITS.page + 1,
      include,
    })) as CommentRow[];
    const hasMore = tops.length > SOCIAL_LIMITS.page;
    const page = tops.slice(0, SOCIAL_LIMITS.page);
    const [replies, total] = await Promise.all([
      page.length
        ? (this.prisma.socialComment.findMany({ where: { AND: [visible, { parentId: { in: page.map((c) => c.id) } }] }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], include }) as Promise<CommentRow[]>)
        : Promise.resolve([] as CommentRow[]),
      this.prisma.socialComment.count({ where: { kind, subjectId: id, removedAt: null, hiddenAt: null } }),
    ]);
    return {
      comments: page.map((c) => this.shapeComment(c, viewerId, replies.filter((r) => r.parentId === c.id))),
      total,
      hasMore,
      word: s.commentWord,
      canModerate: moderator,
      canWrite: s.canWrite,
    };
  }

  /** A comment, or a reply to one (one level: a reply to a reply answers its comment). */
  async addComment(viewerId: string, kind: SocialKindName, id: string, body: unknown) {
    const content = readContent(body);
    const b = (body ?? {}) as Record<string, unknown>;
    const s = await this.writable(viewerId, kind, id);
    let parent: { id: string; authorId: string } | null = null;
    if (typeof b.parentId === 'string' && b.parentId) {
      const row = await this.prisma.socialComment.findUnique({ where: { id: b.parentId }, select: { id: true, kind: true, subjectId: true, parentId: true, authorId: true, removedAt: true } });
      if (!row || row.kind !== kind || row.subjectId !== id || row.removedAt) throw new NotFoundException('Comment not found');
      parent = row.parentId
        ? await this.prisma.socialComment.findUnique({ where: { id: row.parentId }, select: { id: true, authorId: true } })
        : { id: row.id, authorId: row.authorId };
      if (!parent) throw new NotFoundException('Comment not found');
    }
    const create = this.prisma.socialComment.create({
      data: { kind, subjectId: id, authorId: viewerId, parentId: parent?.id ?? null, content },
      include: this.commentInclude(viewerId),
    });
    const row = (kind === 'post'
      ? await (await this.prisma.$transaction([create, this.prisma.feedPost.update({ where: { id }, data: { commentCount: { increment: 1 } } })]))[0]
      : await create) as CommentRow;

    const said = snippet(content);
    if (parent && parent.authorId !== viewerId) {
      await this.notifyOne('feed_reply', parent.authorId, viewerId, s, (name) => `${name} replied to your comment`, said).catch(() => undefined);
    }
    if (s.authorId && s.authorId !== parent?.authorId) {
      await this.notifyGrouped('feed_comment', s.authorId, viewerId, s, said).catch(() => undefined);
    }
    // Anyone the comment names hears of it, unless the lines above told them (docs §190).
    await this.notifyMentions(viewerId, s, content, { where: 'comment', skip: [parent?.authorId ?? '', s.authorId ?? ''] }).catch(() => undefined);
    return { comment: this.shapeComment(row, viewerId) };
  }

  private async ownComment(viewerId: string, commentId: string) {
    const row = await this.prisma.socialComment.findUnique({ where: { id: commentId } });
    if (!row || row.removedAt) throw new NotFoundException('Comment not found');
    if (row.authorId !== viewerId) throw new ForbiddenException('Only its writer can change a comment');
    return row;
  }

  async editComment(viewerId: string, commentId: string, body: unknown) {
    const content = readContent(body);
    const row = await this.ownComment(viewerId, commentId);
    const s = await this.subject(viewerId, row.kind as SocialKindName, row.subjectId);
    await this.notifyMentions(viewerId, s, content, { where: 'comment', before: row.content }).catch(() => undefined);
    const updated = (await this.prisma.socialComment.update({
      where: { id: commentId },
      data: { content, editedAt: new Date() },
      include: this.commentInclude(viewerId),
    })) as CommentRow;
    return { comment: this.shapeComment(updated, viewerId) };
  }

  /** Its writer deletes a comment, and the replies under it go with it. */
  async deleteComment(viewerId: string, commentId: string) {
    const row = await this.ownComment(viewerId, commentId);
    const gone = await this.prisma.socialComment.findMany({ where: { OR: [{ id: commentId }, { parentId: commentId }] }, select: { id: true, hiddenAt: true } });
    const counted = gone.filter((c) => !c.hiddenAt).length;
    const remove = this.prisma.socialComment.deleteMany({ where: { id: { in: gone.map((c) => c.id) } } });
    if (row.kind === 'post' && counted) {
      await this.prisma.$transaction([remove, this.prisma.feedPost.update({ where: { id: row.subjectId }, data: { commentCount: { decrement: counted } } })]);
    } else {
      await remove;
    }
    return { ok: true, removed: gone.length };
  }

  /** «Μου αρέσει» — «Χρήσιμο» under a question — on a comment, on or off. */
  async likeComment(viewerId: string, commentId: string) {
    const row = await this.prisma.socialComment.findUnique({ where: { id: commentId }, select: { id: true, kind: true, subjectId: true, removedAt: true } });
    if (!row || row.removedAt) throw new NotFoundException('Comment not found');
    await this.subject(viewerId, row.kind as SocialKindName, row.subjectId);
    const where = { commentId_userId: { commentId, userId: viewerId } } as const;
    const existing = await this.prisma.socialCommentLike.findUnique({ where });
    const results = await this.prisma.$transaction([
      existing ? this.prisma.socialCommentLike.delete({ where }) : this.prisma.socialCommentLike.create({ data: { commentId, userId: viewerId } }),
      this.prisma.socialComment.update({ where: { id: commentId }, data: { likeCount: existing ? { decrement: 1 } : { increment: 1 } }, select: { likeCount: true } }),
    ]);
    const updated = (await results[1]) as { likeCount: number };
    return { liked: !existing, likes: Math.max(0, updated.likeCount) };
  }

  /** The author of what was answered hides a comment, or shows it again (docs §195). */
  async hideComment(viewerId: string, commentId: string, hidden: boolean) {
    const row = await this.prisma.socialComment.findUnique({ where: { id: commentId } });
    if (!row || row.removedAt) throw new NotFoundException('Comment not found');
    const s = await this.subject(viewerId, row.kind as SocialKindName, row.subjectId);
    if (s.authorId !== viewerId) throw new ForbiddenException('Only the author of what it answers can hide a comment');
    if (Boolean(row.hiddenAt) === hidden) return { hidden };
    const write = this.prisma.socialComment.update({ where: { id: commentId }, data: { hiddenAt: hidden ? new Date() : null } });
    if (row.kind === 'post') {
      await this.prisma.$transaction([write, this.prisma.feedPost.update({ where: { id: row.subjectId }, data: { commentCount: hidden ? { decrement: 1 } : { increment: 1 } } })]);
    } else {
      await write;
    }
    return { hidden };
  }

  // ── Saved, seen ───────────────────────────────────────────────────────────

  async save(viewerId: string, kind: SocialKindName, id: string): Promise<{ saved: boolean }> {
    await this.subject(viewerId, kind, id);
    if (kind === 'post') {
      const existing = await this.prisma.feedBookmark.findUnique({ where: { postId_userId: { postId: id, userId: viewerId } } });
      if (existing) await this.prisma.feedBookmark.delete({ where: { id: existing.id } });
      else await this.prisma.feedBookmark.create({ data: { postId: id, userId: viewerId } });
      return { saved: !existing };
    }
    const where = { kind_subjectId_userId: { kind, subjectId: id, userId: viewerId } } as const;
    const existing = await this.prisma.socialSave.findUnique({ where });
    if (existing) await this.prisma.socialSave.delete({ where });
    else await this.prisma.socialSave.create({ data: { kind, subjectId: id, userId: viewerId } });
    return { saved: !existing };
  }

  /** Everything the reader kept, newest first, as far as they may still see it. */
  async saved(viewerId: string) {
    const take = SOCIAL_LIMITS.saved;
    const [bookmarks, saves] = await Promise.all([
      this.prisma.feedBookmark.findMany({ where: { userId: viewerId }, orderBy: { createdAt: 'desc' }, take, select: { postId: true, createdAt: true } }),
      this.prisma.socialSave.findMany({ where: { userId: viewerId }, orderBy: { createdAt: 'desc' }, take, select: { kind: true, subjectId: true, createdAt: true } }),
    ]);
    const kept = [
      ...bookmarks.map((b) => ({ kind: 'post' as SocialKindName, id: b.postId, at: b.createdAt })),
      ...saves.map((s) => ({ kind: s.kind as SocialKindName, id: s.subjectId, at: s.createdAt })),
    ].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, take);
    const subjects = await this.subjects(viewerId, kept);
    return {
      items: kept.flatMap((k) => {
        const s = subjects.get(subjectKey(k.kind, k.id));
        return s ? [{ kind: s.kind, id: s.id, title: s.title, link: s.link, from: s.from, savedAt: k.at.toISOString() }] : [];
      }),
    };
  }

  /** One reader saw it: half of it on screen for a second (the web decides), once. */
  async view(viewerId: string, kind: SocialKindName, id: string) {
    const s = await this.subject(viewerId, kind, id);
    if (s.authorId === viewerId) return { ok: true, counted: false };
    await this.prisma.socialView.upsert({
      where: { kind_subjectId_userId: { kind, subjectId: id, userId: viewerId } },
      create: { kind, subjectId: id, userId: viewerId },
      update: {},
    });
    return { ok: true, counted: true };
  }

  // ── Telling the author ────────────────────────────────────────────────────

  /**
   * The members a post or a comment names (docs §190), told once: not the
   * writer, not whoever another line already told, not someone named before
   * an edit — and only someone who may read what names them.
   */
  async notifyMentions(actorId: string, s: Subject, content: string, opts: { where: 'post' | 'comment'; before?: string | null; skip?: readonly string[] }): Promise<number> {
    const had = new Set(opts.before ? readMentions(opts.before).map((m) => m.id) : []);
    const skip = new Set([actorId, ...(opts.skip ?? []).filter(Boolean)]);
    const ids = readMentions(content).map((m) => m.id).filter((id) => !had.has(id) && !skip.has(id));
    if (!ids.length) return 0;
    const people = await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true } });
    let told = 0;
    for (const p of people) {
      const seen = (await this.subjects(p.id, [{ kind: s.kind, id: s.id }])).has(subjectKey(s.kind, s.id));
      if (!seen) continue;
      await this.notifyOne('feed_mention', p.id, actorId, s, (name) => `${name} mentioned you in a ${opts.where}`, snippet(content));
      told += 1;
    }
    return told;
  }

  private async nameOf(userId: string): Promise<string> {
    const p = await this.prisma.profile.findUnique({ where: { userId }, select: { displayName: true } });
    return p?.displayName?.trim() || 'A member';
  }

  private async notifyOne(type: 'feed_reply' | 'feed_mention' | 'feed_recommend', recipientId: string, actorId: string, s: Subject, title: (name: string) => string, body: string | null, link?: string) {
    if (!recipientId || recipientId === actorId) return;
    const name = await this.nameOf(actorId);
    await this.notifications.createNotification({
      userId: recipientId,
      type,
      title: title(name),
      body,
      link: link ?? s.link,
      meta: { subject: subjectKey(s.kind, s.id), actorIds: [actorId], actorNames: [name] },
    });
  }

  /**
   * One line per thing and kind of answer (docs §189): while the last
   * notification about it is unread and under a week old, a new answer
   * adds its name to that line and brings it to the top instead of adding
   * a line of its own.
   */
  async notifyGrouped(type: GroupedType, recipientId: string | null, actorId: string, s: Subject, body: string | null) {
    if (!recipientId || recipientId === actorId) return;
    const name = await this.nameOf(actorId);
    const key = subjectKey(s.kind, s.id);
    const prev = await this.prisma.notification.findFirst({
      where: { userId: recipientId, type, readAt: null, createdAt: { gte: new Date(Date.now() - SOCIAL_LIMITS.groupDays * DAY) }, meta: { path: ['subject'], equals: key } },
      orderBy: { createdAt: 'desc' },
    });
    if (prev) {
      const meta = (prev.meta ?? {}) as { actorIds?: unknown; actorNames?: unknown };
      const ids = Array.isArray(meta.actorIds) ? (meta.actorIds as string[]) : [];
      const names = Array.isArray(meta.actorNames) ? (meta.actorNames as string[]) : [];
      const pairs = [[actorId, name], ...ids.map((id, i) => [id, names[i] ?? 'A member'])].filter(([id], i, all) => all.findIndex(([other]) => other === id) === i).slice(0, 200);
      await this.prisma.notification.update({
        where: { id: prev.id },
        data: {
          title: groupedTitle(GROUPED_VERB[type], pairs.map(([, n]) => n), s.kind),
          body: body ?? prev.body,
          meta: { subject: key, actorIds: pairs.map(([id]) => id), actorNames: pairs.map(([, n]) => n) },
          createdAt: new Date(),
        },
      });
      return;
    }
    await this.notifications.createNotification({
      userId: recipientId,
      type,
      title: groupedTitle(GROUPED_VERB[type], [name], s.kind),
      body,
      link: s.link,
      meta: { subject: key, actorIds: [actorId], actorNames: [name] },
    });
  }
}
