'use client';

import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/components/ui/toast';
import type { FeedPostAttachments } from '@/components/feed/FeedPostComposer';
import { createFeedPost, createGroupPost, type FeedPost } from '@/lib/api';
import { DEMO_FEED_EVENT, readComposedPosts } from '@/lib/feed-demo';
import { qk } from '@/lib/query-keys';

/**
 * Posting to the feed (docs §173): the API stores the post and the feed is
 * read again; the preview demo keeps it for the session (`lib/feed-demo.ts`)
 * and says so. A failed publish rejects, so the composer keeps the draft and
 * shows its own inline alert — the page must not swallow the error, which is
 * what cleared a draft on a failed post.
 *
 * `composed` is what the reader has written this session (the demo's kept
 * posts); a stored post joins it too, so it leads the wall until the next
 * read returns it. A post carries its link and pictures when it has them
 * (docs §188); in the demo, a like or a comment on a kept post shows at once.
 */
export function useFeedPublish(): { publish: (content: string, type: FeedPost['type'], attachments?: FeedPostAttachments) => Promise<void>; composed: FeedPost[] } {
  const { success } = useToast();
  const queryClient = useQueryClient();
  const [composed, setComposed] = useState<FeedPost[]>([]);
  useEffect(() => {
    setComposed(readComposedPosts());
    // The demo's session store changed (a like, a save, a comment): its kept
    // posts read again. A stored post is not in that store and is left alone.
    const reread = () => setComposed((before) => {
      const kept = readComposedPosts();
      const keptIds = new Set(kept.map((p) => p.id));
      return [...kept, ...before.filter((p) => !keptIds.has(p.id) && !p.id.startsWith('local-'))];
    });
    window.addEventListener(DEMO_FEED_EVENT, reread);
    return () => window.removeEventListener(DEMO_FEED_EVENT, reread);
  }, []);

  const publish = async (content: string, type: FeedPost['type'], attachments?: FeedPostAttachments) => {
    // For one of the author's groups: the group's own post (docs §190).
    if (attachments?.groupId) {
      await createGroupPost(attachments.groupId, { content, ...(attachments.mediaUrls?.length ? { mediaUrls: attachments.mediaUrls } : {}) });
      await queryClient.invalidateQueries({ queryKey: qk('groups', 'posts', attachments.groupId) });
      success('Posted in the group');
      return;
    }
    const { post, stored } = await createFeedPost({
      content,
      type,
      ...(attachments?.link ? { link: attachments.link } : {}),
      ...(attachments?.mediaUrls?.length ? { mediaUrls: attachments.mediaUrls } : {}),
      ...(attachments?.visibility ? { visibility: attachments.visibility } : {}),
      ...(attachments?.tenantId ? { tenantId: attachments.tenantId } : {}),
    });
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
