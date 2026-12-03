import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_FEED_PREFERENCES, FeedService, hashtags, rankPosts, readPreferences, type RankInput } from './feed.service';
import { SocialService } from '../social/social.service';

const NOW = Date.parse('2026-10-07T12:00:00Z');
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000);
const post = (over: Partial<RankInput> & { id: string }): RankInput => ({
  authorId: `a-${over.id}`,
  authorRole: 'founder',
  createdAt: hoursAgo(1),
  likes: 0,
  comments: 0,
  shares: 0,
  tags: [],
  inNetwork: false,
  isPinned: false,
  ...over,
});

describe('hashtags', () => {
  it('reads Greek and Latin tags, lower-cased, once each, not inside words or URLs', () => {
    expect(hashtags('Raised our pre-seed! #Fundraising #χρηματοδότηση #fundraising')).toEqual(['fundraising', 'χρηματοδότηση']);
    expect(hashtags('see https://x.co/#anchor and C#')).toEqual([]);
  });
});

describe('preferences', () => {
  it('keeps only valid values and clamps numbers', () => {
    expect(
      readPreferences({ topics: ['#AI', 'ai', ''], roles: ['mentor', 'emperor'], contentTypes: ['question', 'spam'], interactionWeights: { likes: 9 }, timeDecayHours: 1, diversityBoost: 2 }),
    ).toEqual({
      topics: ['ai'],
      roles: ['mentor'],
      contentTypes: ['question'],
      interactionWeights: { likes: 5, comments: 1, shares: 1, bookmarks: 1 },
      timeDecayHours: 6,
      diversityBoost: 1,
      quietAuthors: [],
      dismissed: [],
    });
  });

  it('falls back to the defaults for nothing, and to the current value for a partial update', () => {
    expect(readPreferences(undefined)).toEqual(DEFAULT_FEED_PREFERENCES);
    const current = readPreferences({ topics: ['climate'] });
    expect(readPreferences({ timeDecayHours: 24 }, current)).toMatchObject({ topics: ['climate'], timeDecayHours: 24 });
  });
});

describe('ranking', () => {
  it('decays with age, lifts the reader’s topics and network above a few hours’ recency, and says why', () => {
    const prefs = readPreferences({ topics: ['fundraising'] });
    const ranked = rankPosts(
      [post({ id: 'old', createdAt: hoursAgo(200) }), post({ id: 'fresh' }), post({ id: 'topic', createdAt: hoursAgo(5), tags: ['fundraising'] }), post({ id: 'friend', createdAt: hoursAgo(5), inNetwork: true })],
      prefs,
      NOW,
    );
    expect(ranked.map((r) => r.id)).toEqual(['topic', 'friend', 'fresh', 'old']);
    expect(ranked.find((r) => r.id === 'topic')?.reasons).toContain('Matches #fundraising');
    expect(ranked.find((r) => r.id === 'friend')?.reasons).toContain('From a connection');
    expect(ranked.find((r) => r.id === 'old')?.reasons).toEqual(['Recent']);
    // A one-way follow names itself instead of the network (docs §172).
    const followed = rankPosts([post({ id: 'fol', followed: true }), post({ id: 'both', inNetwork: true, followed: true })], prefs, NOW);
    expect(followed.find((r) => r.id === 'fol')?.reasons).toContain('From someone you follow');
    expect(followed.find((r) => r.id === 'both')?.reasons).not.toContain('From someone you follow');
    const investor = rankPosts([post({ id: 'investor', authorRole: 'investor' })], readPreferences({ roles: ['investor'] }), NOW);
    expect(investor[0]?.reasons).toContain('From an investor');
  });

  it('damps engagement so one viral post cannot bury a fresh one, and damps repeated authors', () => {
    const viral = rankPosts([post({ id: 'viral', createdAt: hoursAgo(96), likes: 10_000 }), post({ id: 'new' })], DEFAULT_FEED_PREFERENCES, NOW);
    expect(viral[0].id).toBe('new');
    // Engagement adds at most a quarter, however large it gets.
    const [huge] = rankPosts([post({ id: 'h', likes: 1_000_000 })], DEFAULT_FEED_PREFERENCES, NOW);
    const [none] = rankPosts([post({ id: 'n' })], DEFAULT_FEED_PREFERENCES, NOW);
    expect(huge.score - none.score).toBeLessThanOrEqual(0.25 + 1e-9);
    const same = rankPosts([post({ id: 'a1', authorId: 'x' }), post({ id: 'a2', authorId: 'x' }), post({ id: 'b', authorId: 'y', createdAt: hoursAgo(3) })], readPreferences({ diversityBoost: 0.8 }), NOW);
    expect(same.map((r) => r.id)).toEqual(['a1', 'b', 'a2']);
  });

  it('ranks the trending tab by recent engagement', () => {
    const ranked = rankPosts([post({ id: 'quiet' }), post({ id: 'loud', createdAt: hoursAgo(10), likes: 40, comments: 10 })], DEFAULT_FEED_PREFERENCES, NOW, 'trending');
    expect(ranked[0].id).toBe('loud');
    expect(ranked[0].reasons).toContain('Popular this week');
  });
});

function row(id: string, over: Record<string, unknown> = {}) {
  return {
    id,
    authorId: 'u-b',
    author: { id: 'u-b', role: 'mentor', profile: { displayName: 'Sofia', avatarUrl: null, headline: 'Mentor' } },
    postType: 'question',
    visibility: 'public',
    content: 'How do you price a pilot? #pricing',
    mediaUrls: [],
    linkPreview: null,
    likeCount: 2,
    commentCount: 1,
    shareCount: 0,
    isPinned: false,
    createdAt: hoursAgo(2),
    likes: [],
    bookmarks: [{ id: 'bm' }],
    ...over,
  };
}

/** A comment as the social layer stores it (docs §189). */
function socialRow(id: string, content: string, subjectId = 'p1') {
  return {
    id, kind: 'post', subjectId, authorId: 'u-b', parentId: null, content, likeCount: 0, hiddenAt: null, removedAt: null, editedAt: null,
    createdAt: new Date(NOW), updatedAt: new Date(NOW),
    author: { id: 'u-b', role: 'mentor', profile: { displayName: 'Sofia', avatarUrl: null, headline: 'Mentor' } },
    likes: [],
  };
}

/** The feed with the social layer it reads likes, saves and comments through. */
function feedOf(prisma: ReturnType<typeof prismaMock>) {
  const notifications = { createNotification: vi.fn(async () => ({})) };
  return new FeedService(prisma as never, new SocialService(prisma as never, notifications as never));
}

function prismaMock() {
  return {
    connectionRequest: { findMany: vi.fn(async () => [{ requesterId: 'me', receiverId: 'u-b' }]) },
    feedPreference: { findUnique: vi.fn(async () => null), upsert: vi.fn(async () => ({})) },
    feedHiddenPost: { findMany: vi.fn(async () => [{ postId: 'p-hidden' }]), upsert: vi.fn(async () => ({})), deleteMany: vi.fn(async (_args?: unknown) => ({ count: 1 })) },
    feedPost: {
      findMany: vi.fn(async (_args?: { where?: unknown }) => [row('p1')] as unknown[]),
      findFirst: vi.fn(async () => ({ id: 'p1' })),
      create: vi.fn(async ({ data }: { data: { content: string; postType: string } }) => row('p-new', { content: data.content, postType: data.postType, author: { id: 'me', role: 'founder', profile: { displayName: 'Alex', avatarUrl: null, headline: null } }, bookmarks: [], likeCount: 0, commentCount: 0 })),
      update: vi.fn(async (args?: { data?: Record<string, unknown> }) => row('p1', { ...(args?.data ?? {}), author: { id: 'me', role: 'founder', profile: { displayName: 'Alex', avatarUrl: null, headline: null } } })),
      findUnique: vi.fn(async () => ({ ...row('p1'), authorId: 'me' })),
      delete: vi.fn(async () => ({})),
    },
    tenantMembership: {
      findFirst: vi.fn(async (): Promise<{ tenantId: string } | null> => null),
      findMany: vi.fn(async (): Promise<unknown[]> => []),
    },
    groupMember: { findMany: vi.fn(async (): Promise<unknown[]> => []) },
    socialView: { deleteMany: vi.fn(async () => ({ count: 0 })) },
    user: { findMany: vi.fn(async (): Promise<Array<{ id: string }>> => []) },
    feedLike: { findUnique: vi.fn(async () => null), create: vi.fn(async () => ({})), delete: vi.fn(async () => ({})) },
    feedBookmark: { findUnique: vi.fn(async () => ({ id: 'bm' })), create: vi.fn(async () => ({})), delete: vi.fn(async () => ({})) },
    userFollow: { findMany: vi.fn(async (): Promise<Array<{ followingId: string }>> => []) },
    upload: { findMany: vi.fn(async (_args?: unknown): Promise<Array<{ url: string }>> => []) },
    socialComment: {
      // The replies' read asks for `parentId: { in: [...] }`; the top level for `parentId: null`.
      findMany: vi.fn(async (args?: { where?: unknown }) => (JSON.stringify(args?.where ?? {}).includes('"parentId":{"in"') ? [] : [socialRow('c1', 'Same here')])),
      count: vi.fn(async () => 1),
      findUnique: vi.fn(async () => null),
      deleteMany: vi.fn(async () => ({ count: 2 })),
      create: vi.fn(async ({ data }: { data: { subjectId: string; content: string } }) => socialRow('c-new', data.content, data.subjectId)),
    },
    profile: { findUnique: vi.fn(async () => ({ displayName: 'Alex' })) },
    notification: { findFirst: vi.fn(async () => null), update: vi.fn(async () => ({})) },
    $transaction: vi.fn(async (ops: unknown[]) => ops),
  };
}

describe('FeedService', () => {
  it('serves the client’s FeedPost shape, excluding hidden posts and limited to what the reader may see', async () => {
    const prisma = prismaMock();
    const feed = feedOf(prisma);
    const result = await feed.personalized('me', { limit: 10 }, NOW);
    expect(result.hasMore).toBe(false);
    expect(result.posts[0]).toMatchObject({
      id: 'p1',
      type: 'question',
      author: { id: 'u-b', displayName: 'Sofia', role: 'mentor' },
      likes: 2,
      isLiked: false,
      isBookmarked: true,
      tags: ['pricing'],
      relevanceReasons: expect.arrayContaining(['From a connection']),
    });
    const where = prisma.feedPost.findMany.mock.calls[0]?.[0]?.where;
    expect(JSON.stringify(where)).toContain('"notIn":["p-hidden"]');
    expect(JSON.stringify(where)).toContain('"connections_only"');
    expect(JSON.stringify(where)).toContain('"authorId":{"in":["u-b"]}');
  });

  it('narrows to the reader’s network for the Following tab, and to a tag', async () => {
    const prisma = prismaMock();
    prisma.feedPost.findMany.mockResolvedValue([
      row('p1'),
      row('p2', { authorId: 'u-c', author: { id: 'u-c', role: 'founder', profile: { displayName: 'Nikos', avatarUrl: null, headline: null } }, content: 'Closed our seed #fundraising' }),
    ]);
    const feed = feedOf(prisma);
    expect((await feed.personalized('me', { limit: 10 }, NOW)).posts.map((p) => p.id).sort()).toEqual(['p1', 'p2']);
    expect((await feed.personalized('me', { limit: 10, following: true }, NOW)).posts.map((p) => p.id)).toEqual(['p1']);
    expect((await feed.personalized('me', { limit: 10, topics: ['#Fundraising'] }, NOW)).posts.map((p) => p.id)).toEqual(['p2']);
    expect((await feed.personalized('me', { limit: 10, topics: ['fundraising'], following: true }, NOW)).posts).toEqual([]);
  });

  it('widens Following to people the reader follows, without opening connections_only posts to them', async () => {
    const prisma = prismaMock();
    prisma.userFollow.findMany.mockResolvedValue([{ followingId: 'u-c' }]);
    prisma.feedPost.findMany.mockResolvedValue([
      row('p1'),
      row('p2', { authorId: 'u-c', author: { id: 'u-c', role: 'founder', profile: { displayName: 'Nikos', avatarUrl: null, headline: null } }, content: 'Closed our seed #fundraising' }),
    ]);
    const feed = feedOf(prisma);
    const posts = (await feed.personalized('me', { limit: 10, following: true }, NOW)).posts;
    expect(posts.map((p) => p.id).sort()).toEqual(['p1', 'p2']);
    expect(posts.find((p) => p.id === 'p2')?.relevanceReasons).toContain('From someone you follow');
    // Visibility is unchanged: connections_only still opens to connections only.
    const where = prisma.feedPost.findMany.mock.calls[0]?.[0]?.where;
    expect(JSON.stringify(where)).toContain('"authorId":{"in":["u-b"]}');
  });

  it('toggles a like with its count, toggles a bookmark, and hides for the reader only', async () => {
    const prisma = prismaMock();
    const feed = feedOf(prisma);
    expect(await feed.interact('me', { postId: 'p1', interaction: 'like' })).toEqual({ ok: true, liked: true });
    expect(prisma.feedLike.create).toHaveBeenCalledWith({ data: { postId: 'p1', userId: 'me' } });
    expect(await feed.interact('me', { postId: 'p1', interaction: 'bookmark' })).toEqual({ ok: true, bookmarked: false });
    expect(await feed.interact('me', { postId: 'p1', interaction: 'hide' })).toEqual({ ok: true, hidden: true });
    expect(prisma.feedHiddenPost.upsert).toHaveBeenCalled();
  });

  it('refuses unknown interactions and posts the reader cannot see', async () => {
    const prisma = prismaMock();
    const feed = feedOf(prisma);
    await expect(feed.interact('me', { postId: 'p1', interaction: 'boost' })).rejects.toBeInstanceOf(BadRequestException);
    // The social layer reads what the reader may see; a post outside it is not found.
    prisma.feedPost.findMany.mockResolvedValueOnce([]);
    await expect(feed.interact('me', { postId: 'p-private', interaction: 'like' })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('stores a post and answers with it, refusing empty or oversized text', async () => {
    const prisma = prismaMock();
    const feed = feedOf(prisma);
    const { post: created, stored } = await feed.createPost('me', { content: '  Shipped the pilot #launch ', type: 'milestone' });
    expect(stored).toBe(true);
    expect(created).toMatchObject({ id: 'p-new', type: 'milestone', content: 'Shipped the pilot #launch', author: { id: 'me' } });
    expect(prisma.feedPost.create.mock.calls[0][0].data).toMatchObject({ authorId: 'me', postType: 'milestone_share', visibility: 'public' });
    await expect(feed.createPost('me', { content: '   ' })).rejects.toThrow(/needs some text/);
    await expect(feed.createPost('me', { content: 'x'.repeat(3001) })).rejects.toThrow(/at most 3000/);
  });

  it('counts trending tags over the last week with growth against the week before', async () => {
    const prisma = prismaMock();
    prisma.feedPost.findMany.mockResolvedValueOnce([
      { content: '#ai tools', createdAt: hoursAgo(10), likeCount: 3, commentCount: 1, shareCount: 0 },
      { content: 'more #ai', createdAt: hoursAgo(20), likeCount: 0, commentCount: 0, shareCount: 1 },
      { content: 'old #ai', createdAt: hoursAgo(24 * 10), likeCount: 0, commentCount: 0, shareCount: 0 },
    ] as never);
    const feed = feedOf(prisma);
    expect(await feed.trending(5, NOW)).toEqual({ topics: [{ tag: 'ai', posts: 2, engagement: 5, growth: 100 }] });
  });
});

describe('FeedService comments, links and images (docs §188)', () => {
  it('lists a post’s comments oldest first, and refuses a post the reader cannot see', async () => {
    const prisma = prismaMock();
    const feed = feedOf(prisma);
    const { comments } = await feed.listComments('me', 'p1');
    expect(comments[0]).toMatchObject({ id: 'c1', postId: 'p1', content: 'Same here', author: { id: 'u-b', displayName: 'Sofia' } });
    // The shared conversation, oldest first (docs §189).
    const read = prisma.socialComment.findMany.mock.calls[0][0] as { where: unknown; orderBy: unknown };
    expect(JSON.stringify(read.where)).toContain('"kind":"post","subjectId":"p1"');
    expect(read.orderBy).toEqual([{ createdAt: 'asc' }, { id: 'asc' }]);
    prisma.feedPost.findMany.mockResolvedValueOnce([]);
    await expect(feed.listComments('me', 'p-private')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('adds a comment and moves the post’s count, refusing empty or oversized text', async () => {
    const prisma = prismaMock();
    const feed = feedOf(prisma);
    const { comment } = await feed.addComment('me', 'p1', { content: '  Congratulations!  ' });
    expect(comment).toMatchObject({ id: 'c-new', content: 'Congratulations!' });
    expect(prisma.feedPost.update).toHaveBeenCalledWith({ where: { id: 'p1' }, data: { commentCount: { increment: 1 } } });
    await expect(feed.addComment('me', 'p1', { content: '  ' })).rejects.toThrow(/needs some text/);
    await expect(feed.addComment('me', 'p1', { content: 'x'.repeat(2001) })).rejects.toThrow(/at most 2000/);
  });

  it('stores a web link titled by its host, and refuses anything that is not http(s)', async () => {
    const prisma = prismaMock();
    const feed = feedOf(prisma);
    await feed.createPost('me', { content: 'Our deck', link: 'https://www.harbor.example/deck' });
    expect(prisma.feedPost.create.mock.calls[0][0].data).toMatchObject({ linkPreview: { url: 'https://www.harbor.example/deck', title: 'harbor.example' } });
    await expect(feed.createPost('me', { content: 'x', link: 'javascript:alert(1)' })).rejects.toThrow(/http/);
    await expect(feed.createPost('me', { content: 'x', link: 'not a link' })).rejects.toThrow(/web address/);
  });

  it('takes only images the author uploaded for a post, at most four', async () => {
    const prisma = prismaMock();
    const feed = feedOf(prisma);
    await expect(feed.createPost('me', { content: 'Pilot', mediaUrls: ['https://elsewhere.example/a.png'] })).rejects.toThrow(/you uploaded/);
    prisma.upload.findMany.mockResolvedValueOnce([{ url: '/uploads/feed_1.png' }]);
    await feed.createPost('me', { content: 'Pilot', mediaUrls: ['/uploads/feed_1.png'] });
    expect(prisma.upload.findMany.mock.calls[1][0]).toMatchObject({ where: { userId: 'me', kind: 'feed_media' } });
    expect(prisma.feedPost.create.mock.calls[0][0].data).toMatchObject({ mediaUrls: ['/uploads/feed_1.png'] });
    await expect(feed.createPost('me', { content: 'x', mediaUrls: ['a', 'b', 'c', 'd', 'e'] })).rejects.toThrow(/at most 4/);
  });
});

describe('the reader’s say over the wall (docs §188)', () => {
  it('keeps quiet members and dismissed entries as written, once each, newest kept when full', () => {
    const prefs = readPreferences({ quietAuthors: ['U-Mixed', 'U-Mixed', ' ', 'x'.repeat(101)], dismissed: ['need:Need-1', 'event:e1', 'post:p1', 'nonsense'] });
    expect(prefs.quietAuthors).toEqual(['U-Mixed']);
    expect(prefs.dismissed).toEqual(['need:Need-1', 'event:e1']);
    const many = readPreferences({ quietAuthors: Array.from({ length: 205 }, (_, i) => `u${i}`) });
    expect(many.quietAuthors).toHaveLength(200);
    expect(many.quietAuthors[199]).toBe('u204');
    // A stored row written before §188 reads with empty lists.
    expect(readPreferences({ topics: ['ai'] })).toMatchObject({ quietAuthors: [], dismissed: [] });
  });

  it('sinks a quiet member’s posts to a quarter of their score, without removing them', () => {
    const [loud, quiet] = rankPosts([post({ id: 'q', authorId: 'muted', quiet: true }), post({ id: 'n', createdAt: hoursAgo(30) })], DEFAULT_FEED_PREFERENCES, NOW);
    expect(loud.id).toBe('n');
    expect(quiet.id).toBe('q');
    const [alone] = rankPosts([post({ id: 'q', quiet: true })], DEFAULT_FEED_PREFERENCES, NOW);
    const [plain] = rankPosts([post({ id: 'q' })], DEFAULT_FEED_PREFERENCES, NOW);
    expect(alone.score).toBeCloseTo(plain.score * 0.25, 5);
  });

  it('ranks with the reader’s quiet list', async () => {
    const prisma = prismaMock();
    prisma.feedPreference.findUnique.mockResolvedValueOnce({ prefs: { quietAuthors: ['u-b'] } } as never);
    prisma.feedPost.findMany.mockResolvedValue([
      row('p1'),
      row('p2', { authorId: 'u-c', createdAt: hoursAgo(30), author: { id: 'u-c', role: 'founder', profile: { displayName: 'Nikos', avatarUrl: null, headline: null } } }),
    ]);
    const feed = feedOf(prisma);
    expect((await feed.personalized('me', { limit: 10 }, NOW)).posts.map((p) => p.id)).toEqual(['p2', 'p1']);
  });

  it('quietens a member and takes it back, never the reader themself', async () => {
    const prisma = prismaMock();
    const feed = feedOf(prisma);
    expect((await feed.setQuietAuthor('me', 'u-b', true)).quietAuthors).toEqual(['u-b']);
    const saved = (prisma.feedPreference.upsert.mock.calls as unknown as Array<[{ update: { prefs: { quietAuthors: string[] } } }]>)[0][0];
    expect(saved.update.prefs.quietAuthors).toEqual(['u-b']);
    prisma.feedPreference.findUnique.mockResolvedValueOnce({ prefs: { quietAuthors: ['u-b', 'u-c'] } } as never);
    expect((await feed.setQuietAuthor('me', 'u-b', false)).quietAuthors).toEqual(['u-c']);
    await expect(feed.setQuietAuthor('me', 'me', true)).rejects.toThrow(/own posts/);
    await expect(feed.setQuietAuthor('me', '  ', true)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('dismisses an entry by kind and id, takes it back, and refuses anything else', async () => {
    const prisma = prismaMock();
    const feed = feedOf(prisma);
    expect((await feed.setDismissed('me', 'need:need-orion-angel', true)).dismissed).toEqual(['need:need-orion-angel']);
    prisma.feedPreference.findUnique.mockResolvedValueOnce({ prefs: { dismissed: ['need:need-orion-angel', 'event:e1'] } } as never);
    expect((await feed.setDismissed('me', 'need:need-orion-angel', false)).dismissed).toEqual(['event:e1']);
    await expect(feed.setDismissed('me', 'post:p1', true)).rejects.toThrow(/kind:id/);
    await expect(feed.setDismissed('me', 'need:', true)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('takes back a hide', async () => {
    const prisma = prismaMock();
    const feed = feedOf(prisma);
    expect(await feed.interact('me', { postId: 'p1', interaction: 'unhide' })).toEqual({ ok: true, hidden: false });
    expect(prisma.feedHiddenPost.deleteMany).toHaveBeenCalledWith({ where: { userId: 'me', postId: 'p1' } });
  });
});


describe('a post as an object of its own (docs §190)', () => {
  it('lets only its author change it, marks a change of words, and keeps a change of audience unmarked', async () => {
    const prisma = prismaMock();
    const feed = feedOf(prisma);
    prisma.feedPost.findUnique.mockResolvedValueOnce({ ...row('p1'), authorId: 'u-b' } as never);
    await expect(feed.updatePost('me', 'p1', { content: 'mine now' })).rejects.toBeInstanceOf(ForbiddenException);
    await feed.updatePost('me', 'p1', { content: 'How do you price a pilot? Asking for a friend #pricing' });
    expect(prisma.feedPost.update.mock.calls[0]?.[0]?.data).toMatchObject({ content: 'How do you price a pilot? Asking for a friend #pricing', editedAt: expect.any(Date) });
    await feed.updatePost('me', 'p1', { visibility: 'connections_only' });
    const second = prisma.feedPost.update.mock.calls[1]?.[0]?.data as Record<string, unknown>;
    expect(second).toMatchObject({ visibility: 'connections_only', tenantId: null });
    expect(second.editedAt).toBeUndefined();
    await expect(feed.updatePost('me', 'p1', { content: '  ' })).rejects.toThrow(/needs some text/);
  });

  it('writes for a space only when the author belongs to it', async () => {
    const prisma = prismaMock();
    const feed = feedOf(prisma);
    await expect(feed.createPost('me', { content: 'Cohort news', visibility: 'tenant_only' })).rejects.toThrow(/space you belong to/);
    prisma.tenantMembership.findFirst.mockResolvedValueOnce({ tenantId: 't-harbor' });
    await feed.createPost('me', { content: 'Cohort news', visibility: 'tenant_only' });
    expect(prisma.feedPost.create.mock.calls[0][0].data).toMatchObject({ visibility: 'tenant_only', tenantId: 't-harbor' });
    await feed.createPost('me', { content: 'Only me', visibility: 'private' });
    expect(prisma.feedPost.create.mock.calls[1][0].data).toMatchObject({ visibility: 'private', tenantId: null });
    await feed.createPost('me', { content: 'Anything else reads as everyone', visibility: 'galaxy' });
    expect(prisma.feedPost.create.mock.calls[2][0].data).toMatchObject({ visibility: 'public' });
  });

  it('deletes a post with its conversation, only for its author', async () => {
    const prisma = prismaMock();
    const feed = feedOf(prisma);
    prisma.feedPost.findUnique.mockResolvedValueOnce({ id: 'p1', authorId: 'u-b' } as never);
    await expect(feed.deletePost('me', 'p1')).rejects.toBeInstanceOf(ForbiddenException);
    prisma.feedPost.findUnique.mockResolvedValueOnce({ id: 'p1', authorId: 'me' } as never);
    expect(await feed.deletePost('me', 'p1')).toEqual({ ok: true });
    expect(prisma.socialComment.deleteMany).toHaveBeenCalledWith({ where: { kind: 'post', subjectId: 'p1' } });
    expect(prisma.feedPost.delete).toHaveBeenCalledWith({ where: { id: 'p1' } });
  });

  it('reads one member’s posts as the reader may see them, newest first', async () => {
    const prisma = prismaMock();
    const feed = feedOf(prisma);
    prisma.feedPost.findMany.mockResolvedValueOnce([row('p1'), row('p2')] as never);
    const { posts, hasMore } = await feed.authorPosts('me', 'u-b', { limit: 1 });
    expect(posts.map((p) => p.id)).toEqual(['p1']);
    expect(hasMore).toBe(true);
    const where = JSON.stringify(prisma.feedPost.findMany.mock.calls[0]?.[0]?.where);
    expect(where).toContain('"authorId":"u-b"');
    expect(where).toContain('"connections_only"');
  });

  it('offers the author’s spaces and groups as audiences', async () => {
    const prisma = prismaMock();
    prisma.tenantMembership.findMany.mockResolvedValueOnce([{ tenant: { id: 't1', name: 'Harbor Labs' } }]);
    prisma.groupMember.findMany.mockResolvedValueOnce([{ group: { id: 'g1', name: 'Athens Founders' } }]);
    expect(await feedOf(prisma).audiences('me')).toEqual({ spaces: [{ id: 't1', name: 'Harbor Labs' }], groups: [{ id: 'g1', name: 'Athens Founders' }] });
  });

  it('narrows to what organisations publish', async () => {
    const prisma = prismaMock();
    prisma.feedPost.findMany.mockResolvedValue([
      row('p-person'),
      row('p-org', { organizationId: 'org-1' }),
      row('p-org-role', { author: { id: 'u-o', role: 'org', profile: { displayName: 'Harbor Labs', avatarUrl: null, headline: null } }, authorId: 'u-o' }),
    ] as never);
    const posts = (await feedOf(prisma).personalized('me', { limit: 10, orgs: true }, NOW)).posts;
    expect(posts.map((p) => p.id).sort()).toEqual(['p-org', 'p-org-role']);
  });
});
