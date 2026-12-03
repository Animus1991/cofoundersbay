import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import type { FeedPost } from '@/lib/api';
import { qk } from '@/lib/query-keys';

type Page = { posts: FeedPost[]; hasMore?: boolean; nextCursor?: string };
/** The post page's read (docs §189). */
type One = { post: FeedPost };

function patchPosts(posts: FeedPost[], postId: string, patch: (post: FeedPost) => FeedPost): FeedPost[] {
  let changed = false;
  const next = posts.map((p) => {
    if (p?.id !== postId) return p;
    changed = true;
    return patch(p);
  });
  return changed ? next : posts;
}

/**
 * One post, changed wherever the reader can see it (docs §188): Home's wall,
 * its My network read, every /feed tab and page. A like on Home is a like on
 * /feed the moment the reader gets there, without reading the feed again.
 * Any other answer under the `feed` key (preferences, topics) is left as it is.
 */
export function patchFeedPost(queryClient: QueryClient, postId: string, patch: (post: FeedPost) => FeedPost): void {
  queryClient.setQueriesData({ queryKey: qk('feed') }, (old: unknown) => {
    if (!old || typeof old !== 'object') return old;
    const pages = (old as InfiniteData<Page>).pages;
    if (Array.isArray(pages)) {
      let changed = false;
      const nextPages = pages.map((page) => {
        if (!page || !Array.isArray(page.posts)) return page;
        const posts = patchPosts(page.posts, postId, patch);
        if (posts === page.posts) return page;
        changed = true;
        return { ...page, posts };
      });
      return changed ? { ...(old as InfiniteData<Page>), pages: nextPages } : old;
    }
    const posts = (old as Page).posts;
    if (Array.isArray(posts)) {
      const next = patchPosts(posts, postId, patch);
      return next === posts ? old : { ...(old as Page), posts: next };
    }
    const one = (old as One).post;
    if (one && typeof one === 'object' && one.id === postId) return { ...(old as One), post: patch(one) };
    return old;
  });
}

/**
 * A deleted post leaves every list at once (docs §190): Home's wall, every
 * /feed tab and page, a member's posts. The post page's own read is left;
 * that page goes back to the feed.
 */
export function removeFeedPost(queryClient: QueryClient, postId: string): void {
  queryClient.setQueriesData({ queryKey: qk('feed') }, (old: unknown) => {
    if (!old || typeof old !== 'object') return old;
    const drop = (posts: FeedPost[]) => posts.filter((p) => p?.id !== postId);
    const pages = (old as InfiniteData<Page>).pages;
    if (Array.isArray(pages)) {
      return { ...(old as InfiniteData<Page>), pages: pages.map((page) => (page && Array.isArray(page.posts) ? { ...page, posts: drop(page.posts) } : page)) };
    }
    const posts = (old as Page).posts;
    if (Array.isArray(posts)) return { ...(old as Page), posts: drop(posts) };
    return old;
  });
}

/** A like, toggled: the heart and its count together. */
export const toggleLike = (post: FeedPost): FeedPost => ({ ...post, isLiked: !post.isLiked, likes: Math.max(0, post.likes + (post.isLiked ? -1 : 1)) });

/** A save, toggled. */
export const toggleSave = (post: FeedPost): FeedPost => ({ ...post, isBookmarked: !post.isBookmarked });
