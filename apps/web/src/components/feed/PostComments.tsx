'use client';

import { useQueryClient } from '@tanstack/react-query';
import { SocialComments } from '@/components/social/SocialComments';
import type { FeedPost } from '@/lib/api';
import { patchFeedPost } from '@/lib/feed-cache';

/**
 * The conversation under a post (docs §188, §189), the same on /feed, on
 * Home's wall and on the post's page: the shared conversation, with replies,
 * «Μου αρέσει» — «Χρήσιμο» under a question — and the writer's edit and
 * delete. The post's count moves with it everywhere the post is shown.
 */
export function PostComments({ post, onAdded, className }: { post: FeedPost; onAdded?: () => void; className?: string }) {
  const queryClient = useQueryClient();
  return (
    <SocialComments
      subject={{ kind: 'post', id: post.id }}
      total={post.comments}
      onCountChange={(delta) => {
        patchFeedPost(queryClient, post.id, (p) => ({ ...p, comments: Math.max(0, p.comments + delta) }));
        if (delta > 0) onAdded?.();
      }}
      className={className}
    />
  );
}
