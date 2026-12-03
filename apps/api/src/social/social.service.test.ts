import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { personJoin, table } from '../../test/social-fake-db';
import { SocialService } from './social.service';
import { commentWord, groupedTitle, reactionWord, readSubjectKey, subjectLink } from './social.kinds';

const people = {
  me: { name: 'Alex Reader' },
  maria: { name: 'Maria Kosta' },
  nikos: { name: 'Nikos Pappas' },
  eleni: { name: 'Eleni Vlachou' },
};

/** The rows one test starts from; every write lands here and is read back. */
function world() {
  const comments: Record<string, unknown>[] = [];
  const commentLikes: Record<string, unknown>[] = [];
  const db = {
    feedPost: table([
      { id: 'p1', authorId: 'maria', content: 'We closed our pre-seed round today', postType: 'milestone_share', likeCount: 3, commentCount: 0, visibility: 'public', isHidden: false, publishAt: null },
      { id: 'p-ask', authorId: 'nikos', content: 'How do you price a pilot?', postType: 'question', likeCount: 0, commentCount: 0, visibility: 'public', isHidden: false, publishAt: null },
    ], 'post', { author: personJoin(people, 'authorId') }),
    founderUpdate: table([
      { id: 'u-open', authorId: 'maria', title: 'October: first paying customers', visibility: 'public', milestoneId: null },
      { id: 'u-milestone', authorId: 'maria', title: 'We launched', visibility: 'public', milestoneId: 'm1' },
      { id: 'u-followers', authorId: 'nikos', title: 'Runway update', visibility: 'followers', milestoneId: null },
    ], 'update', { author: personJoin(people, 'authorId') }),
    userFollow: table([], 'follow'),
    commitmentCard: table([{ id: 'n1', ownerId: 'eleni', title: 'A designer for two weeks' }], 'need', { owner: personJoin(people, 'ownerId') }),
    event: table([{ id: 'e1', creatorId: 'nikos', title: 'Founders breakfast' }], 'event', { creator: personJoin(people, 'creatorId') }),
    program: table([{ id: 'pr1', createdById: 'eleni', name: 'Spring cohort', isPublic: true, status: 'upcoming' }], 'program', { organization: () => ({ name: 'Harbor Labs', logoUrl: null }) }),
    groupPost: table([
      { id: 'gp-open', authorId: 'nikos', content: 'Welcome everyone', groupId: 'g-open', deletedAt: null, group: { privacy: 'public' } },
      { id: 'gp-closed', authorId: 'nikos', content: 'Members only', groupId: 'g-closed', deletedAt: null, group: { privacy: 'private' } },
    ], 'gpost', { author: personJoin(people, 'authorId') }),
    groupMember: table([], 'gm'),
    groupPostReaction: table([{ id: 'r-old', postId: 'gp-open', userId: 'eleni', emoji: '❤️', createdAt: new Date() }], 'gpr', { user: personJoin(people, 'userId') }),
    connectionRequest: table([], 'conn'),
    tenantMembership: table([], 'tm'),
    feedLike: table([], 'like', { user: personJoin(people, 'userId') }),
    feedBookmark: table([], 'bm'),
    socialReaction: table([], 'react', { user: personJoin(people, 'userId') }),
    socialComment: table(comments, 'c', {
      author: personJoin(people, 'authorId'),
      likes: (row, args: { where?: { userId?: string } }) => commentLikes.filter((l) => l.commentId === row.id && l.userId === args?.where?.userId).map((l) => ({ id: l.id })),
    }),
    socialCommentLike: table(commentLikes, 'cl'),
    socialSave: table([], 'save'),
    socialView: table([], 'view'),
    profile: { findUnique: async ({ where }: { where: { userId: string } }) => ({ displayName: people[where.userId as keyof typeof people]?.name ?? null }) },
    notification: table([], 'note'),
    user: table([{ id: 'me' }, { id: 'maria' }, { id: 'nikos' }, { id: 'eleni' }], 'user'),
    $transaction: async (ops: Array<Promise<unknown>>) => Promise.all(ops),
  };
  const notifications = { createNotification: (data: Record<string, unknown>) => db.notification.create({ data: { readAt: null, ...data } }) };
  const social = new SocialService(db as never, notifications as never);
  return { db, social };
}

describe('the social layer’s words (docs §189)', () => {
  it('reads subject keys, and says «Συγχαρητήρια» only for milestones', () => {
    expect(readSubjectKey('update:abc-1')).toEqual({ kind: 'update', id: 'abc-1' });
    expect(readSubjectKey('people:1')).toBeNull();
    expect(readSubjectKey('post:')).toBeNull();
    expect(reactionWord('post', { postType: 'milestone_share' })).toBe('congrats');
    expect(reactionWord('post', { postType: 'text' })).toBe('like');
    expect(reactionWord('update', { milestone: true })).toBe('congrats');
    expect(reactionWord('need', {})).toBe('like');
    expect(commentWord('post', 'question')).toBe('useful');
    expect(commentWord('post', 'help_request')).toBe('useful');
    expect(commentWord('update', null)).toBe('like');
  });

  it('names one person, then the newest and how many others', () => {
    expect(groupedTitle('reacted to', ['Maria Kosta'], 'post')).toBe('Maria Kosta reacted to your post');
    expect(groupedTitle('commented on', ['Maria Kosta', 'Nikos'], 'update')).toBe('Maria Kosta and 1 other commented on your update');
    expect(groupedTitle('commented on', ['A', 'B', 'C', 'D', 'E'], 'program')).toBe('A and 4 others commented on your programme');
    expect(subjectLink('group_post', 'gp1', { groupId: 'g1' })).toBe('/groups/g1?post=gp1');
    expect(subjectLink('post', 'p1')).toBe('/feed/p1');
  });
});

describe('SocialService (docs §189)', () => {
  it('lets a reader react to a founder update, and tells its author once per update', async () => {
    const { db, social } = world();
    expect(await social.react('me', 'update', 'u-open')).toEqual({ reacted: true, reactions: 1, word: 'like' });
    expect(db.notification.rows).toHaveLength(1);
    expect(db.notification.rows[0]).toMatchObject({ userId: 'maria', type: 'feed_reaction', title: 'Alex Reader reacted to your update', link: '/updates?update=u-open' });
    // A second member's reaction joins the same unread line.
    expect((await social.react('nikos', 'update', 'u-open')).reactions).toBe(2);
    expect(db.notification.rows).toHaveLength(1);
    expect(db.notification.rows[0].title).toBe('Nikos Pappas and 1 other reacted to your update');
    // Pressing again takes it back, and tells nobody.
    expect(await social.react('me', 'update', 'u-open')).toMatchObject({ reacted: false, reactions: 1 });
    expect(db.notification.rows).toHaveLength(1);
  });

  it('says «Συγχαρητήρια» on an update that carries a milestone', async () => {
    const { social } = world();
    expect((await social.react('me', 'update', 'u-milestone')).word).toBe('congrats');
  });

  it('keeps a followers-only update from anyone who does not follow its author', async () => {
    const { db, social } = world();
    await expect(social.react('me', 'update', 'u-followers')).rejects.toBeInstanceOf(NotFoundException);
    db.userFollow.rows.push({ id: 'f1', followerId: 'me', followingId: 'nikos' });
    expect((await social.react('me', 'update', 'u-followers')).reacted).toBe(true);
  });

  it('opens a public group’s post to read but lets only members answer it; a private one stays closed', async () => {
    const { db, social } = world();
    expect((await social.comments('me', 'group_post', 'gp-open')).canWrite).toBe(false);
    await expect(social.react('me', 'group_post', 'gp-open')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(social.comments('me', 'group_post', 'gp-closed')).rejects.toBeInstanceOf(NotFoundException);
    db.groupMember.rows.push({ id: 'm', userId: 'me', groupId: 'g-open' });
    // The wall's word is 👍 there, and Eleni's ❤️ counts too.
    expect(await social.react('me', 'group_post', 'gp-open')).toMatchObject({ reacted: true, reactions: 2 });
    expect(db.groupPostReaction.rows.find((r) => r.userId === 'me')?.emoji).toBe('👍');
  });

  it('counts a page of things at once, and tells only the author how many saw theirs', async () => {
    const { db, social } = world();
    await social.react('me', 'need', 'n1');
    await social.addComment('maria', 'need', 'n1', { content: 'Happy to help next week' });
    await social.view('nikos', 'update', 'u-open');
    await social.view('maria', 'update', 'u-open'); // its author: not counted
    const mine = await social.summary('maria', ['update:u-open', 'need:n1', 'event:nope', 'bogus']);
    expect(Object.keys(mine.items).sort()).toEqual(['need:n1', 'update:u-open']);
    expect(mine.items['update:u-open']).toMatchObject({ views: 1, mine: true, reactions: 0 });
    expect(mine.items['need:n1']).toMatchObject({ reactions: 1, reacted: false, comments: 1, views: null, mine: false });
    const theirs = await social.summary('me', ['update:u-open', 'need:n1']);
    expect(theirs.items['update:u-open'].views).toBeNull();
    expect(theirs.items['need:n1'].reacted).toBe(true);
    expect(db.socialView.rows).toHaveLength(1);
  });

  it('threads one level of replies, and tells the comment’s writer and the subject’s author apart', async () => {
    const { db, social } = world();
    const { comment: first } = await social.addComment('me', 'event', 'e1', { content: 'Is it in English?' });
    const { comment: reply } = await social.addComment('eleni', 'event', 'e1', { content: 'Yes, both', parentId: first.id });
    // A reply to a reply answers the comment.
    const { comment: deeper } = await social.addComment('maria', 'event', 'e1', { content: 'Thanks!', parentId: reply.id });
    expect(deeper.parentId).toBe(first.id);
    const thread = await social.comments('me', 'event', 'e1');
    expect(thread.comments).toHaveLength(1);
    expect(thread.comments[0].replies.map((r) => r.content)).toEqual(['Yes, both', 'Thanks!']);
    expect(thread.total).toBe(3);
    const notes = db.notification.rows.map((n) => `${n.userId}:${n.type}`);
    expect(notes).toContain('me:feed_reply');
    expect(notes).toContain('nikos:feed_comment');
    expect(db.notification.rows.filter((n) => n.userId === 'nikos')).toHaveLength(1);
    expect(db.notification.rows.find((n) => n.userId === 'nikos')?.title).toBe('Maria Kosta and 2 others commented on your event');
  });

  it('moves a post’s own comment count, and lets only the writer edit or delete', async () => {
    const { db, social } = world();
    const { comment } = await social.addComment('me', 'post', 'p1', { content: 'Congratulations!' });
    await social.addComment('nikos', 'post', 'p1', { content: 'Well done', parentId: comment.id });
    expect(db.feedPost.rows.find((p) => p.id === 'p1')?.commentCount).toBe(2);
    await expect(social.editComment('nikos', comment.id, { content: 'hijack' })).rejects.toBeInstanceOf(ForbiddenException);
    const { comment: edited } = await social.editComment('me', comment.id, { content: 'Congratulations, Maria!' });
    expect(edited.editedAt).not.toBeNull();
    expect(await social.deleteComment('me', comment.id)).toEqual({ ok: true, removed: 2 });
    expect(db.feedPost.rows.find((p) => p.id === 'p1')?.commentCount).toBe(0);
    await expect(social.addComment('me', 'post', 'p1', { content: '   ' })).rejects.toThrow(/needs some text/);
    await expect(social.addComment('me', 'post', 'p1', { content: 'x'.repeat(2001) })).rejects.toThrow(/at most 2000/);
  });

  it('lets the subject’s author hide a comment: its writer still sees it, marked; others do not', async () => {
    const { social } = world();
    const { comment } = await social.addComment('nikos', 'update', 'u-open', { content: 'Buy my course' });
    await expect(social.hideComment('nikos', comment.id, true)).rejects.toBeInstanceOf(ForbiddenException);
    expect(await social.hideComment('maria', comment.id, true)).toEqual({ hidden: true });
    expect((await social.comments('me', 'update', 'u-open')).comments).toHaveLength(0);
    expect((await social.comments('nikos', 'update', 'u-open')).comments[0]).toMatchObject({ hidden: true, mine: true });
    const own = await social.comments('maria', 'update', 'u-open');
    expect(own.canModerate).toBe(true);
    expect(own.comments[0].hidden).toBe(true);
    expect(own.total).toBe(0);
  });

  it('says «Χρήσιμο» under a question, and counts each reader once', async () => {
    const { social } = world();
    const { comment } = await social.addComment('maria', 'post', 'p-ask', { content: 'Charge for the pilot, refund on conversion' });
    expect((await social.comments('me', 'post', 'p-ask')).word).toBe('useful');
    expect(await social.likeComment('me', comment.id)).toEqual({ liked: true, likes: 1 });
    expect(await social.likeComment('nikos', comment.id)).toEqual({ liked: true, likes: 2 });
    expect(await social.likeComment('me', comment.id)).toEqual({ liked: false, likes: 1 });
    expect((await social.comments('nikos', 'post', 'p-ask')).comments[0]).toMatchObject({ likes: 1, liked: true });
  });

  it('keeps things for later — a post in its bookmarks, the rest in saves — newest first', async () => {
    const { social } = world();
    expect(await social.save('me', 'post', 'p1')).toEqual({ saved: true });
    await new Promise((r) => setTimeout(r, 5));
    expect(await social.save('me', 'program', 'pr1')).toEqual({ saved: true });
    const { items } = await social.saved('me');
    expect(items.map((i) => `${i.kind}:${i.id}`)).toEqual(['program:pr1', 'post:p1']);
    expect(items[0]).toMatchObject({ title: 'Spring cohort', link: '/programs/pr1', from: { name: 'Harbor Labs', square: true } });
    expect(await social.save('me', 'program', 'pr1')).toEqual({ saved: false });
    expect((await social.saved('me')).items).toHaveLength(1);
  });

  it('lists who reacted, newest first, with the total', async () => {
    const { social } = world();
    await social.react('me', 'program', 'pr1');
    await social.react('nikos', 'program', 'pr1');
    const { people: who, total } = await social.reactors('maria', 'program', 'pr1');
    expect(total).toBe(2);
    expect(who.map((p) => p.displayName).sort()).toEqual(['Alex Reader', 'Nikos Pappas']);
  });
});

describe('naming members (docs §190)', () => {
  it('tells whoever a comment names, once, and only if they may read it', async () => {
    const { db, social } = world();
    await social.addComment('me', 'update', 'u-open', { content: 'Thanks @[Nikos Pappas](nikos) and @[Eleni Vlachou](eleni)!' });
    const mentions = db.notification.rows.filter((n) => n.type === 'feed_mention');
    expect(mentions.map((n) => n.userId).sort()).toEqual(['eleni', 'nikos']);
    expect(mentions[0]).toMatchObject({ title: 'Alex Reader mentioned you in a comment', body: 'Thanks @Nikos Pappas and @Eleni Vlachou!' });
    // The update's author got the comment line; naming her adds nothing.
    await social.addComment('nikos', 'update', 'u-open', { content: '@[Maria Kosta](maria) congrats' });
    expect(db.notification.rows.filter((n) => n.userId === 'maria' && n.type === 'feed_mention')).toHaveLength(0);
    // A followers-only update: someone who does not follow is not told.
    db.userFollow.rows.push({ id: 'f1', followerId: 'me', followingId: 'nikos' });
    await social.addComment('me', 'update', 'u-followers', { content: 'cc @[Eleni Vlachou](eleni)' });
    expect(db.notification.rows.filter((n) => n.userId === 'eleni' && n.type === 'feed_mention')).toHaveLength(1);
  });

  it('tells only the newly named after an edit', async () => {
    const { db, social } = world();
    const { comment } = await social.addComment('me', 'need', 'n1', { content: 'cc @[Nikos Pappas](nikos)' });
    await social.editComment('me', comment.id, { content: 'cc @[Nikos Pappas](nikos) @[Maria Kosta](maria)' });
    const told = db.notification.rows.filter((n) => n.type === 'feed_mention').map((n) => n.userId);
    expect(told).toEqual(['nikos', 'maria']);
  });
});
