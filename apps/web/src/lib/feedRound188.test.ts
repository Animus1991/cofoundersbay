import { QueryClient, type InfiniteData } from '@tanstack/react-query';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import type { FeedPost } from '@/lib/api';
import { patchFeedPost, toggleLike, toggleSave } from '@/lib/feed-cache';
import {
  addComposedPost,
  addDemoComment,
  demoHiddenPostIds,
  readComposedPosts,
  readDemoComments,
  readDemoFeedSay,
  recordDemoReaction,
  setDemoFeedSay,
  withDemoReactions,
} from '@/lib/feed-demo';
import { curateFeed, curateSinceVisit, type FeedItem } from '@/lib/home-feed';
import { resolvePreviewApi } from '@/lib/preview-api';
import { qk } from '@/lib/query-keys';

/**
 * The feed answered where it is read (docs §188): one like changes the post
 * in every list, the wall orders what is new first and a quiet member last,
 * and the demo keeps a session's likes, comments, hides and say.
 */
const post = (id: string, over: Partial<FeedPost> = {}): FeedPost => ({
  id,
  author: { id: `a-${id}`, displayName: `Author ${id}` },
  type: 'update',
  content: `post ${id}`,
  likes: 2,
  comments: 0,
  shares: 0,
  isLiked: false,
  isBookmarked: false,
  createdAt: '2099-01-01T00:00:00.000Z',
  ...over,
});

describe('patchFeedPost', () => {
  it('changes one post in every feed list — paged or not — and leaves other answers alone', () => {
    const client = new QueryClient();
    const paged: InfiniteData<{ posts: FeedPost[]; hasMore: boolean }, number> = { pages: [{ posts: [post('p1'), post('p2')], hasMore: true }], pageParams: [0] };
    client.setQueryData(qk('feed', 'home-wall'), paged);
    client.setQueryData(qk('feed', 'home-feed', 'network'), { posts: [post('p1')], hasMore: false });
    client.setQueryData(qk('feed', 'preferences'), { topics: ['ai'] });
    patchFeedPost(client, 'p1', toggleLike);
    expect(client.getQueryData<typeof paged>(qk('feed', 'home-wall'))?.pages[0].posts[0]).toMatchObject({ isLiked: true, likes: 3 });
    expect(client.getQueryData<typeof paged>(qk('feed', 'home-wall'))?.pages[0].posts[1]).toMatchObject({ isLiked: false, likes: 2 });
    expect(client.getQueryData<{ posts: FeedPost[] }>(qk('feed', 'home-feed', 'network'))?.posts[0]).toMatchObject({ isLiked: true, likes: 3 });
    expect(client.getQueryData(qk('feed', 'preferences'))).toEqual({ topics: ['ai'] });
    patchFeedPost(client, 'p1', toggleSave);
    expect(client.getQueryData<{ posts: FeedPost[] }>(qk('feed', 'home-feed', 'network'))?.posts[0].isBookmarked).toBe(true);
    // A like taken back never goes below zero.
    expect(toggleLike(post('z', { likes: 0, isLiked: true })).likes).toBe(0);
  });
});

const item = (id: string, over: Partial<FeedItem> = {}): FeedItem => ({
  id,
  kind: 'post',
  at: 0,
  why: { en: 'x', el: 'x' },
  title: id,
  mark: { name: id },
  href: `/feed?post=${id}`,
  action: { en: 'See', el: 'Δείτε' },
  ...over,
});

describe('the wall’s order (docs §188)', () => {
  it('puts a quiet member’s entries last of their kind', () => {
    const list = curateFeed([item('loud-old', { at: 1 }), item('quiet-new', { at: 9, quiet: true }), item('loud-new', { at: 5 })], 10);
    expect(list.map((i) => i.id)).toEqual(['loud-new', 'loud-old', 'quiet-new']);
  });

  it('lists what arrived since the last visit first, with the line between', () => {
    const last = Date.parse('2099-01-05T00:00:00.000Z');
    const items = [
      item('old-post', { when: '2099-01-01T00:00:00.000Z', at: 1 }),
      item('new-post', { when: '2099-01-06T00:00:00.000Z', at: 2 }),
      item('event', { kind: 'event', at: 0 }),
      item('mine', { pinned: true, at: 3 }),
    ];
    const { items: ordered, earlierFrom } = curateSinceVisit(items, 10, last);
    expect(ordered.map((i) => i.id)).toEqual(['mine', 'new-post', 'event', 'old-post']);
    expect(earlierFrom).toBe(2);
    // No last visit, or nothing new: no line.
    expect(curateSinceVisit(items, 10, null).earlierFrom).toBeNull();
    expect(curateSinceVisit([items[0], items[2]], 10, last).earlierFrom).toBeNull();
    // The limit holds across both parts, and the line waits until the older part shows.
    expect(curateSinceVisit(items, 2, last)).toMatchObject({ earlierFrom: null });
  });
});

describe('the demo keeps the session’s answers (docs §188)', () => {
  beforeEach(() => sessionStorage.clear());

  it('toggles likes and saves as the API does, and reads them over the posts', () => {
    const base = post('post-x', { likes: 47 });
    expect(recordDemoReaction('post-x', 'like', base)).toEqual({ ok: true, liked: true });
    expect(withDemoReactions(base)).toMatchObject({ isLiked: true, likes: 48 });
    expect(recordDemoReaction('post-x', 'like', base)).toEqual({ ok: true, liked: false });
    expect(withDemoReactions(base)).toMatchObject({ isLiked: false, likes: 47 });
    recordDemoReaction('post-x', 'bookmark', base);
    expect(withDemoReactions(base).isBookmarked).toBe(true);
    recordDemoReaction('post-x', 'hide', base);
    expect(demoHiddenPostIds().has('post-x')).toBe(true);
    recordDemoReaction('post-x', 'unhide', base);
    expect(demoHiddenPostIds().has('post-x')).toBe(false);
  });

  it('keeps comments and counts them on the post', () => {
    addDemoComment({ id: 'c1', postId: 'post-x', author: { id: 'me', displayName: 'Alex' }, content: 'Nice', createdAt: '2099-01-01T00:00:00.000Z' });
    expect(readDemoComments('post-x').map((c) => c.content)).toEqual(['Nice']);
    expect(withDemoReactions(post('post-x')).comments).toBe(1);
  });

  it('keeps a composed post’s pictures and link', () => {
    addComposedPost({ content: 'Deck', type: 'update', author: { id: 'me', displayName: 'You' }, images: ['data:image/png;base64,AA'], link: { url: 'https://harbor.example/', title: 'harbor.example' } });
    expect(readComposedPosts()[0]).toMatchObject({ images: ['data:image/png;base64,AA'], link: { url: 'https://harbor.example/' } });
  });

  it('keeps the reader’s say: quiet members and dismissed entries, with undo', () => {
    setDemoFeedSay('quietAuthors', 'user-marcus', true);
    setDemoFeedSay('dismissed', 'need:need-1', true);
    expect(readDemoFeedSay()).toEqual({ quietAuthors: ['user-marcus'], dismissed: ['need:need-1'] });
    setDemoFeedSay('quietAuthors', 'user-marcus', false);
    expect(readDemoFeedSay().quietAuthors).toEqual([]);
  });

  it('answers comments, reactions, the say and a post with a link through the demo API', () => {
    const thread = resolvePreviewApi('/api/feed/posts/post-1/comments') as { comments: Array<{ content: string }> };
    expect(thread.comments.length).toBeGreaterThan(0);
    const added = resolvePreviewApi('/api/feed/posts/post-1/comments', { method: 'POST', body: JSON.stringify({ content: 'Bravo' }) }) as { comment: { content: string } };
    expect(added.comment.content).toBe('Bravo');
    expect(() => resolvePreviewApi('/api/feed/posts/post-1/comments', { method: 'POST', body: JSON.stringify({ content: '  ' }) })).toThrow(/needs some text/);
    expect(resolvePreviewApi('/api/feed/interaction', { method: 'POST', body: JSON.stringify({ postId: 'post-1', interaction: 'hide' }) })).toEqual({ ok: true, hidden: true });
    const feed = resolvePreviewApi('/api/feed/personalized?limit=6') as { posts: FeedPost[] };
    expect(feed.posts.some((p) => p.id === 'post-1')).toBe(false);
    resolvePreviewApi('/api/feed/quiet/user-marcus', { method: 'POST' });
    expect((resolvePreviewApi('/api/feed/preferences') as { quietAuthors: string[] }).quietAuthors).toEqual(['user-marcus']);
    expect(() => resolvePreviewApi('/api/feed/dismissed/post%3Ap1', { method: 'POST' })).toThrow(/kind:id/);
    const made = resolvePreviewApi('/api/feed/posts', { method: 'POST', body: JSON.stringify({ content: 'Deck', type: 'update', link: 'https://www.harbor.example/deck' }) }) as { post: FeedPost; stored: boolean };
    expect(made.stored).toBe(false);
    expect(made.post.link).toEqual({ url: 'https://www.harbor.example/deck', title: 'harbor.example' });
    expect(() => resolvePreviewApi('/api/feed/posts', { method: 'POST', body: JSON.stringify({ content: 'x', link: 'javascript:alert(1)' }) })).toThrow(/http/);
  });
});

describe('the wall’s shape (docs §188)', () => {
  const wall = readFileSync('src/components/home/HomeFeedSection.tsx', 'utf8');
  const card = wall.slice(wall.indexOf('function FeedCard'), wall.indexOf('const TABS'));

  it('lays the card’s link under its controls, never around them', () => {
    expect(card).toMatch(/className="absolute inset-0 z-\[1\]/);
    expect(card).toMatch(/relative z-\[2\] flex items-center gap-1/);
    expect(card).not.toMatch(/<Link[^>]*>\s*<Card/);
  });

  it('uses the same post foot and conversation as /feed', () => {
    const postCard = readFileSync('src/components/feed/PostCard.tsx', 'utf8');
    for (const part of ['<PostReactions', '<PostComments', '<PostMedia']) {
      expect(card).toContain(part);
      expect(postCard).toContain(part);
    }
    expect(postCard).not.toMatch(/not saved yet/);
  });

  it('says the reader’s two choices in the owner’s words', () => {
    const copy = readFileSync('src/components/feed/FeedHiddenLine.tsx', 'utf8');
    expect(copy).toContain('Δεν με ενδιαφέρει');
    expect(copy).toContain('Λιγότερα από αυτό το μέλος');
  });

  it('asks for new posts on a timer and never pushes them in', () => {
    expect(wall).toMatch(/const POLL_MS = 60_000/);
    expect(wall).toMatch(/document\.visibilityState !== 'visible'/);
    expect(wall).toMatch(/νέες αναρτήσεις/);
  });
});
