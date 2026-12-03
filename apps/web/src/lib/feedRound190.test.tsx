import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/toast';
import { LanguagePreferenceProvider } from '@/lib/i18n/LanguagePreferenceContext';
import { PostText } from '@/components/social/PostText';
import { PostCard } from '@/components/feed/PostCard';
import type { FeedPost } from '@/lib/api';
import { filterFeed, type FeedItem } from '@/lib/home-feed';
import { resolvePreviewApi } from '@/lib/preview-api';

const api = vi.hoisted(() => ({ updateFeedPost: vi.fn(), deleteFeedPost: vi.fn() }));
vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), ...api }));
vi.mock('@/hooks/useStoredUser', () => ({ useStoredUser: () => ({ id: 'me', displayName: 'Alex Reader' }) }));

function wrap(node: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <LanguagePreferenceProvider>
        <ToastProvider>{node}</ToastProvider>
      </LanguagePreferenceProvider>
    </QueryClientProvider>,
  );
}

const post = (over: Partial<FeedPost> = {}): FeedPost => ({
  id: 'p1',
  author: { id: 'me', displayName: 'Alex Reader' },
  type: 'update',
  content: 'Shipped the pilot',
  likes: 0,
  comments: 0,
  shares: 0,
  isLiked: false,
  isBookmarked: false,
  createdAt: '2099-01-01T00:00:00.000Z',
  ...over,
});

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
beforeEach(() => { api.updateFeedPost.mockReset(); api.deleteFeedPost.mockReset(); sessionStorage.clear(); });

describe('what in a post can be followed (docs §190)', () => {
  it('links a #topic to the feed, an @name to the profile and an address to its page', () => {
    wrap(<PostText text={'Met @[Maria Kosta](u-1) about #fundraising — notes at https://harbor.example/notes.'} />);
    expect(screen.getByRole('link', { name: '@Maria Kosta' }).getAttribute('href')).toBe('/profiles/u-1');
    expect(screen.getByRole('link', { name: '#fundraising' }).getAttribute('href')).toBe('/feed?tag=fundraising');
    const url = screen.getByRole('link', { name: 'harbor.example/notes' });
    expect(url.getAttribute('href')).toBe('https://harbor.example/notes');
    expect(url.getAttribute('rel')).toContain('noopener');
    // The full stop after the address is the sentence's, not the link's.
    expect(document.body.textContent).toContain('harbor.example/notes.');
  });

  it('does not read a C# or an anchor as a topic', () => {
    wrap(<PostText text="We write C# and link x.co/#anchor" />);
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });
});

describe('the author’s own post (docs §190)', () => {
  it('offers Edit and Delete instead of Report, marks an edit and names a narrower audience', async () => {
    api.updateFeedPost.mockResolvedValue({ post: post({ content: 'Shipped the pilot, at last', editedAt: '2099-01-02T00:00:00.000Z' }) });
    wrap(<PostCard post={post({ visibility: 'connections_only' })} onLike={vi.fn()} onBookmark={vi.fn()} onShare={vi.fn()} onReport={vi.fn()} />);
    expect(screen.getByText('Connections')).toBeTruthy();
    const menu = screen.getByRole('button', { name: /Open post actions/ });
    fireEvent.pointerDown(menu, { button: 0, ctrlKey: false });
    fireEvent.keyDown(menu, { key: 'Enter' });
    expect(await screen.findByRole('menuitem', { name: /Edit/ })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: /Report/ })).toBeNull();
    fireEvent.click(screen.getByRole('menuitem', { name: /Edit/ }));
    fireEvent.change(screen.getByRole('textbox', { name: /Edit your post/ }), { target: { value: 'Shipped the pilot, at last' } });
    fireEvent.click(within(document.querySelector('[data-post-editor]') as HTMLElement).getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(api.updateFeedPost).toHaveBeenCalledWith('p1', { content: 'Shipped the pilot, at last' }));
  });

  it('asks before deleting, then deletes', async () => {
    api.deleteFeedPost.mockResolvedValue({ ok: true });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const onDeleted = vi.fn();
    wrap(<PostCard post={post()} onLike={vi.fn()} onBookmark={vi.fn()} onShare={vi.fn()} onReport={vi.fn()} onDeleted={onDeleted} />);
    const menu = screen.getByRole('button', { name: /Open post actions/ });
    fireEvent.pointerDown(menu, { button: 0, ctrlKey: false });
    fireEvent.keyDown(menu, { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitem', { name: /Delete/ }));
    await waitFor(() => expect(api.deleteFeedPost).toHaveBeenCalledWith('p1'));
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
  });

  it('keeps Report and the reader’s say on someone else’s post', async () => {
    wrap(<PostCard post={post({ author: { id: 'u-b', displayName: 'Sofia' } })} onLike={vi.fn()} onBookmark={vi.fn()} onShare={vi.fn()} onReport={vi.fn()} onNotInterested={vi.fn()} />);
    const menu = screen.getByRole('button', { name: /Open post actions/ });
    fireEvent.pointerDown(menu, { button: 0, ctrlKey: false });
    fireEvent.keyDown(menu, { key: 'Enter' });
    expect(await screen.findByRole('menuitem', { name: /Report/ })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: /^Edit/ })).toBeNull();
  });
});

describe('the Trending tab (docs §190)', () => {
  it('keeps only the week’s most answered posts, in the server’s order', () => {
    const item = (id: string, trend?: number): FeedItem => ({
      id, kind: 'post', at: 0, why: { en: '', el: '' }, title: id, mark: { name: id }, href: '/', action: { en: '', el: '' }, ...(trend !== undefined ? { trend } : {}),
    });
    expect(filterFeed([item('a'), item('b', 1), item('c', 0)], 'trending').map((i) => i.id)).toEqual(['c', 'b']);
  });
});

describe('the demo’s posts as objects of their own (docs §190)', () => {
  const call = (path: string, method = 'GET', body?: unknown) =>
    resolvePreviewApi(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) }) as Record<string, unknown>;

  it('lets the reader change and delete only their own posts', () => {
    const created = call('/api/feed/posts', 'POST', { content: 'Draft words', type: 'update', visibility: 'connections_only' }) as { post: FeedPost };
    expect(created.post.visibility).toBe('connections_only');
    const edited = call(`/api/feed/posts/${created.post.id}`, 'PATCH', { content: 'Better words' }) as { post: FeedPost };
    expect(edited.post).toMatchObject({ content: 'Better words', editedAt: expect.any(String) });
    expect(() => call('/api/feed/posts/post-1', 'PATCH', { content: 'not mine' })).toThrow(/Only its author/);
    expect(call(`/api/feed/posts/${created.post.id}`, 'DELETE')).toEqual({ ok: true });
  });

  it('offers the demo’s space and groups, lists a member’s posts, and finds posts by their words', () => {
    const audiences = call('/api/feed/audiences') as { spaces: unknown[]; groups: unknown[] };
    expect(audiences.spaces.length).toBeGreaterThan(0);
    const elena = call('/api/feed/authors/user-elena/posts') as { posts: FeedPost[] };
    expect(elena.posts.every((p) => p.author.id === 'user-elena')).toBe(true);
    const found = call('/api/search?q=seed&category=posts') as { results: Array<{ type: string; href: string }> };
    expect(found.results.length).toBeGreaterThan(0);
    expect(found.results.every((r) => r.type === 'post' && r.href.startsWith('/feed/'))).toBe(true);
    const orgs = call('/api/feed/personalized?scope=orgs') as { posts: FeedPost[] };
    expect(orgs.posts.map((p) => p.author.role)).toEqual(['org']);
  });
});
