import { describe, expect, it } from 'vitest';
import { authorRelation, curateFeed, filterFeed, type FeedItem, type FeedKind } from './home-feed';

const item = (id: string, kind: FeedKind, at: number): FeedItem => ({
  id,
  kind,
  at,
  why: { en: 'w', el: 'w' },
  title: id,
  mark: { name: id },
  href: '/',
  action: { en: 'a', el: 'a' },
});

describe('the curated feed', () => {
  it('gives each kind a turn, founders\' updates first', () => {
    const out = curateFeed([item('p', 'post', 9), item('e', 'event', 8), item('m', 'member', 7), item('u', 'update', 1)]);
    expect(out.map((i) => i.id)).toEqual(['u', 'm', 'e', 'p']);
  });

  it('takes the newest of a kind first', () => {
    const out = curateFeed([item('old', 'post', 1), item('new', 'post', 3), item('mid', 'post', 2)]);
    expect(out.map((i) => i.id)).toEqual(['new', 'mid', 'old']);
  });

  it('does not let one busy source fill the screen', () => {
    const out = curateFeed([
      item('p1', 'post', 10), item('p2', 'post', 9), item('p3', 'post', 8),
      item('e1', 'event', 2), item('e2', 'event', 1),
    ]);
    expect(out.map((i) => i.id)).toEqual(['e1', 'p1', 'e2', 'p2', 'p3']);
  });

  it('shows what is left rather than hide it when only one kind remains', () => {
    const out = curateFeed([item('p1', 'post', 3), item('p2', 'post', 2), item('p3', 'post', 1)]);
    expect(out).toHaveLength(3);
  });

  it('stops at the limit', () => {
    expect(curateFeed(Array.from({ length: 20 }, (_, i) => item(`x${i}`, i % 2 ? 'post' : 'event', i)), 12)).toHaveLength(12);
  });

  it('does not change the list it was given', () => {
    const source = [item('a', 'post', 1), item('b', 'post', 2)];
    curateFeed(source);
    expect(source.map((i) => i.id)).toEqual(['a', 'b']);
  });

  it('leads with the pinned entries, newest first, inside the limit', () => {
    const out = curateFeed([
      { ...item('mine', 'post', 5), pinned: true },
      { ...item('older-mine', 'post', 1), pinned: true },
      item('e', 'event', 9),
      item('u', 'update', 8),
    ], 3);
    expect(out.map((i) => i.id)).toEqual(['mine', 'older-mine', 'u']);
  });

  it('keeps the pinned entry out of the rotation it would also take', () => {
    const out = curateFeed([
      { ...item('mine', 'post', 5), pinned: true },
      item('p', 'post', 4),
      item('e', 'event', 3),
    ]);
    expect(out.map((i) => i.id)).toEqual(['mine', 'e', 'p']);
  });
});

describe('filterFeed', () => {
  const items = [
    item('u', 'update', 1),
    { ...item('n', 'need', 2), network: true },
    { ...item('p-net', 'post', 3), network: true },
    { ...item('e', 'event', 4), org: true },
    { ...item('g', 'program', 5), org: true },
    { ...item('p-org', 'post', 6), org: true },
    item('p', 'post', 7),
  ];

  it('For you keeps everything, My network only what links to the reader, Organisations only theirs', () => {
    expect(filterFeed(items, 'for_you')).toHaveLength(items.length);
    expect(filterFeed(items, 'network').map((i) => i.id)).toEqual(['n', 'p-net']);
    expect(filterFeed(items, 'orgs').map((i) => i.id)).toEqual(['e', 'g', 'p-org']);
  });
});

describe('authorRelation', () => {
  const ctx = { myId: 'me', connected: (id: string) => id === 'con', followed: new Set(['fol']) };

  it('reads self before the network, and none of it as community', () => {
    expect(authorRelation('me', ctx)).toBe('self');
    expect(authorRelation('con', ctx)).toBe('connection');
    expect(authorRelation('fol', ctx)).toBe('following');
    expect(authorRelation('stranger', ctx)).toBe('community');
    expect(authorRelation(null, ctx)).toBe('community');
    expect(authorRelation(undefined, ctx)).toBe('community');
  });

  it('a connection that is also followed stays a connection', () => {
    expect(authorRelation('con', { ...ctx, followed: new Set(['con']) })).toBe('connection');
  });
});
