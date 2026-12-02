import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import type { FeedPost } from '@/lib/api';
import { useFeedPublish } from './useFeedPublish';

const mocks = vi.hoisted(() => ({
  createFeedPost: vi.fn(),
  readComposedPosts: vi.fn((): FeedPost[] => []),
  success: vi.fn(),
  error: vi.fn(),
}));

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  createFeedPost: mocks.createFeedPost,
}));
vi.mock('@/lib/feed-demo', () => ({ readComposedPosts: mocks.readComposedPosts, DEMO_FEED_EVENT: 'cfb:demo-feed' }));
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ success: mocks.success, error: mocks.error }) }));

const post = (id: string): FeedPost => ({
  id,
  author: { id: 'me', displayName: 'Alex' },
  type: 'update',
  content: `post ${id}`,
  likes: 0,
  comments: 0,
  shares: 0,
  isLiked: false,
  isBookmarked: false,
  createdAt: '2030-01-01T00:00:00.000Z',
});

function wrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  return {
    client,
    invalidate,
    wrap: ({ children }: { children?: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  };
}

beforeEach(() => {
  mocks.createFeedPost.mockReset();
  mocks.readComposedPosts.mockReset().mockReturnValue([]);
  mocks.success.mockReset();
  mocks.error.mockReset();
});
afterEach(cleanup);

describe('useFeedPublish', () => {
  it('stored: leads composed with the post, invalidates the feed and toasts', async () => {
    const { invalidate, wrap } = wrapper();
    mocks.createFeedPost.mockResolvedValue({ post: post('p-1'), stored: true });
    const { result } = renderHook(() => useFeedPublish(), { wrapper: wrap });
    await act(async () => { await result.current.publish('hello', 'update'); });
    expect(mocks.createFeedPost).toHaveBeenCalledWith({ content: 'hello', type: 'update' });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['feed'] });
    expect(result.current.composed[0]?.id).toBe('p-1');
    expect(mocks.success).toHaveBeenCalledWith('Posted');
  });

  it('a stored post already in composed does not repeat', async () => {
    const { wrap } = wrapper();
    mocks.readComposedPosts.mockReturnValue([post('p-1'), post('p-0')]);
    mocks.createFeedPost.mockResolvedValue({ post: post('p-1'), stored: true });
    const { result } = renderHook(() => useFeedPublish(), { wrapper: wrap });
    await waitFor(() => expect(result.current.composed).toHaveLength(2));
    await act(async () => { await result.current.publish('again', 'update'); });
    expect(result.current.composed.map((p) => p.id)).toEqual(['p-1', 'p-0']);
  });

  it('demo: reads composed back from the session overlay', async () => {
    const { invalidate, wrap } = wrapper();
    mocks.createFeedPost.mockResolvedValue({ post: post('local-1'), stored: false });
    mocks.readComposedPosts.mockReturnValue([post('local-1')]);
    const { result } = renderHook(() => useFeedPublish(), { wrapper: wrap });
    await act(async () => { await result.current.publish('demo post', 'question'); });
    expect(invalidate).not.toHaveBeenCalled();
    expect(result.current.composed.map((p) => p.id)).toEqual(['local-1']);
    expect(mocks.success).toHaveBeenCalledWith('Posted', 'Kept for this session — this is the demo, so nothing is stored.');
  });

  it('a failed publish rejects so the composer keeps the draft, and toasts nothing', async () => {
    const { wrap } = wrapper();
    mocks.createFeedPost.mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => useFeedPublish(), { wrapper: wrap });
    await expect(result.current.publish('lost?', 'update')).rejects.toThrow('offline');
    expect(mocks.success).not.toHaveBeenCalled();
    expect(mocks.error).not.toHaveBeenCalled();
    expect(result.current.composed).toEqual([]);
  });

  it('sends a post’s link and pictures only when it has them (docs §188)', async () => {
    const { wrap } = wrapper();
    mocks.createFeedPost.mockResolvedValue({ post: post('p-2'), stored: true });
    const { result } = renderHook(() => useFeedPublish(), { wrapper: wrap });
    await act(async () => { await result.current.publish('deck', 'update', { link: 'https://harbor.example/deck', mediaUrls: ['/uploads/a.png'] }); });
    expect(mocks.createFeedPost).toHaveBeenCalledWith({ content: 'deck', type: 'update', link: 'https://harbor.example/deck', mediaUrls: ['/uploads/a.png'] });
    await act(async () => { await result.current.publish('plain', 'update', {}); });
    expect(mocks.createFeedPost).toHaveBeenLastCalledWith({ content: 'plain', type: 'update' });
  });

  it('demo: reads its kept posts again when the session store changes (docs §188)', async () => {
    const { wrap } = wrapper();
    mocks.readComposedPosts.mockReturnValue([post('local-1')]);
    const { result } = renderHook(() => useFeedPublish(), { wrapper: wrap });
    await waitFor(() => expect(result.current.composed[0]?.likes).toBe(0));
    mocks.readComposedPosts.mockReturnValue([{ ...post('local-1'), likes: 1, isLiked: true }]);
    act(() => { window.dispatchEvent(new Event('cfb:demo-feed')); });
    await waitFor(() => expect(result.current.composed[0]?.likes).toBe(1));
  });
});
