'use client';

import { createElement, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { BilingualText } from '@/components/common/BilingualText';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { useToast } from '@/components/ui/toast';
import { deleteFeedPost, updateFeedPost, type FeedPost } from '@/lib/api';
import { patchFeedPost, removeFeedPost } from '@/lib/feed-cache';

/**
 * The author's own post (docs §190): change its words or audience, or
 * delete it — the change is the same in every list that shows it, at once,
 * and a refusal says so and changes nothing.
 */
export function useOwnPost() {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const { success, error: showError } = useToast();

  const edit = useCallback(async (post: FeedPost, patch: Parameters<typeof updateFeedPost>[1]): Promise<boolean> => {
    try {
      const { post: updated } = await updateFeedPost(post.id, patch);
      patchFeedPost(queryClient, post.id, (p) => ({
        ...p,
        content: updated.content,
        editedAt: updated.editedAt ?? p.editedAt,
        visibility: updated.visibility ?? p.visibility,
        type: updated.type ?? p.type,
        link: updated.link,
        images: updated.images,
        tags: updated.tags ?? p.tags,
      }));
      success('Post updated');
      return true;
    } catch (err) {
      showError('Could not save the change', err instanceof Error ? err.message : 'Please try again');
      return false;
    }
  }, [queryClient, success, showError]);

  const remove = useCallback(async (post: FeedPost): Promise<boolean> => {
    const ok = await confirm({
      title: createElement(BilingualText, { en: 'Delete this post?', el: 'Διαγραφή αυτής της ανάρτησης;', compact: true }),
      description: createElement(BilingualText, { en: 'Its comments and reactions go with it. This cannot be undone.', el: 'Φεύγουν μαζί τα σχόλια και οι αντιδράσεις της. Δεν αναιρείται.', wrap: true }),
      confirmLabel: createElement(BilingualText, { en: 'Delete post', el: 'Διαγραφή ανάρτησης', compact: true, secondaryClassName: 'text-destructive-foreground' }),
      variant: 'destructive',
    });
    if (!ok) return false;
    try {
      await deleteFeedPost(post.id);
      removeFeedPost(queryClient, post.id);
      success('Post deleted');
      return true;
    } catch (err) {
      showError('Could not delete the post', err instanceof Error ? err.message : 'Please try again');
      return false;
    }
  }, [queryClient, confirm, success, showError]);

  return { edit, remove };
}
