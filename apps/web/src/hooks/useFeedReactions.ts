'use client';

import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/components/ui/toast';
import { recordFeedInteraction, setFeedAuthorQuiet, setFeedEntryDismissed, type FeedPost } from '@/lib/api';
import { patchFeedPost, toggleLike, toggleSave } from '@/lib/feed-cache';
import { qk } from '@/lib/query-keys';

/**
 * Like, save and share a post from wherever it is read (docs §188): the
 * heart and its count change at once in every list that shows the post, the
 * server follows, and a refusal puts them back and says so. Share copies the
 * post's link (/feed?post=…), as /feed always has, and counts it.
 */
export function useFeedReactions() {
  const queryClient = useQueryClient();
  const { success, error: showError } = useToast();

  const toggle = useCallback(async (post: FeedPost, interaction: 'like' | 'bookmark'): Promise<boolean> => {
    const flip = interaction === 'like' ? toggleLike : toggleSave;
    patchFeedPost(queryClient, post.id, flip);
    try {
      await recordFeedInteraction({ postId: post.id, interaction });
      if (interaction === 'bookmark') success(post.isBookmarked ? 'Removed from saved' : 'Post saved');
      return true;
    } catch (err) {
      // The server kept the old state: the same flip puts it back.
      patchFeedPost(queryClient, post.id, flip);
      showError(interaction === 'like' ? 'Could not record the like' : 'Could not save the post', err instanceof Error ? err.message : 'Please try again');
      return false;
    }
  }, [queryClient, success, showError]);

  const share = useCallback(async (post: FeedPost): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/feed?post=${encodeURIComponent(post.id)}`);
    } catch {
      showError('Could not copy the link', 'Your browser did not allow it.');
      return false;
    }
    success('Link copied to clipboard!');
    patchFeedPost(queryClient, post.id, (p) => ({ ...p, shares: p.shares + 1 }));
    void recordFeedInteraction({ postId: post.id, interaction: 'share' }).catch(() => {
      /* the link is copied; a lost count is not worth a second message */
    });
    return true;
  }, [queryClient, success, showError]);

  return {
    like: useCallback((post: FeedPost) => toggle(post, 'like'), [toggle]),
    save: useCallback((post: FeedPost) => toggle(post, 'bookmark'), [toggle]),
    share,
  };
}

/**
 * The reader's say over what they are shown (docs §188): a post or an entry
 * that is not for them, fewer posts from one member — and Undo for each.
 * Every write is the server's (a hidden post, the quiet list, the dismissed
 * entries); the lists that read them are marked stale, not read again, so
 * nothing on the screen moves by itself — the next visit simply leaves them
 * out. Each call resolves false after saying what failed.
 */
export function useFeedSay() {
  const queryClient = useQueryClient();
  const { error: showError } = useToast();

  const run = useCallback(async (write: () => Promise<unknown>, failure: string): Promise<boolean> => {
    try {
      await write();
      void queryClient.invalidateQueries({ queryKey: qk('feed'), refetchType: 'none' });
      return true;
    } catch (err) {
      showError(failure, err instanceof Error ? err.message : 'Please try again');
      return false;
    }
  }, [queryClient, showError]);

  return {
    hidePost: useCallback((postId: string, hidden: boolean) => run(
      () => recordFeedInteraction({ postId, interaction: hidden ? 'hide' : 'unhide' }),
      hidden ? 'Could not hide the post' : 'Could not show the post again',
    ), [run]),
    quietAuthor: useCallback((authorId: string, quiet: boolean) => run(
      () => setFeedAuthorQuiet(authorId, quiet),
      quiet ? 'Could not change what you see' : 'Could not undo',
    ), [run]),
    dismissEntry: useCallback((key: string, dismissed: boolean) => run(
      () => setFeedEntryDismissed(key, dismissed),
      dismissed ? 'Could not change what you see' : 'Could not undo',
    ), [run]),
  };
}
