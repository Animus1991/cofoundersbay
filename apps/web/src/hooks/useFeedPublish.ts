'use client';

import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/components/ui/toast';
import { createFeedPost, type FeedPost } from '@/lib/api';
import { readComposedPosts } from '@/lib/feed-demo';
import { qk } from '@/lib/query-keys';

/**
 * Posting to the feed (docs §172): the API stores the post and the feed is
 * read again; the preview demo keeps it for the session (`lib/feed-demo.ts`)
 * and says so. A failed publish rejects, so the composer keeps the draft and
 * shows its own inline alert — the page must not swallow the error, which is
 * what cleared a draft on a failed post.
 *
 * `composed` is what the reader has written this session (the demo's kept
 * posts); a stored post joins it too, so it leads the wall until the next
 * read returns it.
 */
export function useFeedPublish(): { publish: (content: string, type: FeedPost['type']) => Promise<void>; composed: FeedPost[] } {
  const { success } = useToast();
  const queryClient = useQueryClient();
  const [composed, setComposed] = useState<FeedPost[]>([]);
  useEffect(() => {
    setComposed(readComposedPosts());
  }, []);

  const publish = async (content: string, type: FeedPost['type']) => {
    const { post, stored } = await createFeedPost({ content, type });
    if (stored) {
      setComposed((before) => [post, ...before.filter((p) => p.id !== post.id)]);
      await queryClient.invalidateQueries({ queryKey: qk('feed') });
      success('Posted');
      return;
    }
    setComposed(readComposedPosts());
    success('Posted', 'Kept for this session — this is the demo, so nothing is stored.');
  };

  return { publish, composed };
}
