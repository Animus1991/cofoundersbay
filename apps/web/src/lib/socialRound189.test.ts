import { beforeEach, describe, expect, it } from 'vitest';
import { previewSocialApi, type DemoPostBase, type SocialWorldContext } from './demo/social-world';
import { notificationEl } from './notification-text';
import { commentLikeCount, reactionCount, socialKey, subjectPath, viewCount } from './social';

describe('the social layer’s words (docs §189)', () => {
  it('counts with the kind’s word, in both languages', () => {
    expect(reactionCount('like', 47)).toEqual({ en: '47 likes', el: '47 μου αρέσει' });
    expect(reactionCount('congrats', 1)).toEqual({ en: '1 congratulation', el: '1 συγχαρητήρια' });
    expect(commentLikeCount('useful', 3)).toEqual({ en: '3 found it useful', el: '3 το βρήκαν χρήσιμο' });
    expect(viewCount(1).el).toBe('1 το είδε');
    expect(socialKey({ kind: 'group_post', id: 'gp1' })).toBe('group_post:gp1');
    expect(subjectPath({ kind: 'post', id: 'p 1' })).toBe('/feed/p%201');
    expect(subjectPath({ kind: 'update', id: 'u1' })).toBe('/updates?update=u1');
  });
});

describe('the notifications in Greek, with no one’s gender guessed (docs §189)', () => {
  it('reads one name and many', () => {
    expect(notificationEl('Maria Kosta reacted to your update')).toBe('Νέα αντίδραση από Maria Kosta στην ενημέρωσή σας');
    expect(notificationEl('Maria Kosta and 4 others commented on your post')).toBe('Σχόλια από Maria Kosta και 4 ακόμη στην ανάρτησή σας');
    expect(notificationEl('Nikos and 1 other reacted to your programme')).toBe('Αντιδράσεις από Nikos και 1 ακόμη στο πρόγραμμά σας');
    expect(notificationEl('Eleni commented on your group post')).toBe('Νέο σχόλιο από Eleni στην ανάρτησή σας στην ομάδα');
    expect(notificationEl('Eleni replied to your comment')).toBe('Απάντηση από Eleni στο σχόλιό σας');
    expect(notificationEl('Eleni shared your need')).toBe('Αναδημοσίευση της ανάγκης σας από Eleni');
  });
});

describe('the demo’s social world (docs §189)', () => {
  const posts: Record<string, DemoPostBase> = {
    'post-1': { likes: 47, isLiked: false, isBookmarked: false, comments: 12, reaction: 'congrats', mine: false, type: 'milestone' },
  };
  const ctx: SocialWorldContext = {
    post: (id) => posts[id] ?? null,
    postComments: (id) => (id === 'post-1' ? [{ id: 'c-1a', author: { id: 'user-marcus', displayName: 'Marcus Chen' }, content: 'Huge step', createdAt: '2026-09-04T10:40:00.000Z' }] : []),
    describe: (kind, id) => ({ title: `${kind} ${id}`, from: { name: 'Someone', avatarUrl: null, square: false } }),
    togglePost: (id, what) => {
      const p = posts[id];
      if (what === 'like') { p.likes += p.isLiked ? -1 : 1; p.isLiked = !p.isLiked; } else p.isBookmarked = !p.isBookmarked;
    },
    postIds: () => Object.keys(posts),
  };
  const api = (path: string, method = 'GET', body: Record<string, unknown> = {}) => {
    const [pathname, query = ''] = path.split('?');
    return previewSocialApi(pathname, method, body, new URLSearchParams(query), ctx) as Record<string, unknown>;
  };

  beforeEach(() => sessionStorage.clear());

  it('serves counts for the sample things and keeps the reader’s reaction for the session', () => {
    const before = api('/api/social/summary?keys=update:upd-elena-1,update:upd-me-1,event:none,bogus') as { items: Record<string, { reactions: number; comments: number; views: number | null }> };
    expect(before.items['update:upd-elena-1']).toMatchObject({ reactions: 9, comments: 3, views: null });
    expect(before.items['update:upd-me-1']).toMatchObject({ views: 37 });
    expect(before.items['event:none']).toMatchObject({ reactions: 0, comments: 0 });
    expect(api('/api/social/update/upd-elena-1/react', 'POST')).toMatchObject({ reacted: true, reactions: 10 });
    const after = api('/api/social/summary?keys=update:upd-elena-1') as { items: Record<string, { reactions: number; reacted: boolean }> };
    expect(after.items['update:upd-elena-1']).toMatchObject({ reactions: 10, reacted: true });
  });

  it('threads a reply, edits and deletes the reader’s own comment, and refuses another’s', () => {
    const { comment } = api('/api/social/event/ev-demo-day/comments', 'POST', { content: 'See you there' }) as { comment: { id: string } };
    // A reply to a reply answers its comment.
    api('/api/social/event/ev-demo-day/comments', 'POST', { content: 'Thanks', parentId: 'sc-e1b' });
    const read = api('/api/social/event/ev-demo-day/comments') as { comments: Array<{ id: string; content: string; replies: Array<{ content: string }> }> };
    expect(read.comments.find((c) => c.id === 'sc-e1a')?.replies.map((r) => r.content)).toEqual(['Both — the pitches in English, the tables in whatever works.', 'Thanks']);
    expect(read.comments.at(-1)?.content).toBe('See you there');
    expect(api(`/api/social/comments/${comment.id}`, 'PATCH', { content: 'See you all there' })).toMatchObject({ comment: { content: 'See you all there' } });
    expect(api(`/api/social/comments/${comment.id}`, 'DELETE')).toEqual({ ok: true, removed: 1 });
    expect(() => api('/api/social/comments/sc-e1a', 'DELETE')).toThrow(/Only its writer/);
    expect(() => api('/api/social/event/ev-demo-day/comments', 'POST', { content: '   ' })).toThrow(/needs some text/);
  });

  it('lets the reader hide comments only under what they wrote', () => {
    expect(api('/api/social/comments/sc-u3a/hide', 'POST')).toEqual({ hidden: true });
    expect(() => api('/api/social/comments/sc-u1b/hide', 'POST')).toThrow(/Only the author/);
  });

  it('answers a post’s like and save through the feed’s own store, and its sample comments', () => {
    expect(api('/api/social/post/post-1/react', 'POST')).toMatchObject({ reacted: true, reactions: 48, word: 'congrats' });
    expect(api('/api/social/post/post-1/save', 'POST')).toEqual({ saved: true });
    const read = api('/api/social/post/post-1/comments') as { comments: Array<{ content: string }>; total: number };
    expect(read.comments.map((c) => c.content)).toEqual(['Huge step']);
    expect(read.total).toBe(12);
    expect(api('/api/social/comments/c-1a/like', 'POST')).toEqual({ liked: true, likes: 1 });
  });

  it('keeps saved things newest first', () => {
    // An earlier case saved post-1 in the feed's own store; start from none.
    posts['post-1'].isBookmarked = false;
    api('/api/social/program/prog-seed-autumn-2026/save', 'POST');
    const saved = api('/api/social/saved') as { items: Array<{ kind: string; id: string }> };
    expect(saved.items.map((i) => `${i.kind}:${i.id}`)).toEqual(['program:prog-seed-autumn-2026']);
  });
});
