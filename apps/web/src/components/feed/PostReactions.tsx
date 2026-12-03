'use client';

import { SocialFoot } from '@/components/social/SocialFoot';
import type { FeedPost } from '@/lib/api';
import { reactionCount, type ReactionWord } from '@/lib/social';

/** The one word a post's reaction says (docs §189): «Συγχαρητήρια» on a milestone. */
export function postWord(post: Pick<FeedPost, 'type'> & Partial<Pick<FeedPost, 'reaction'>>): ReactionWord {
  return post.reaction ?? (post.type === 'milestone' || post.type === 'achievement' ? 'congrats' : 'like');
}

/** A post's counts as the reader says them, each only when there is one. */
export function postCounts(post: Pick<FeedPost, 'likes' | 'comments' | 'shares'> & Partial<Pick<FeedPost, 'type' | 'reaction'>>, lang: 'en' | 'el'): string[] {
  const out: string[] = [];
  if (post.likes > 0) out.push(reactionCount(postWord({ type: post.type ?? 'update', reaction: post.reaction }), post.likes)[lang]);
  if (post.comments > 0) out.push(lang === 'el' ? `${post.comments} ${post.comments === 1 ? 'σχόλιο' : 'σχόλια'}` : `${post.comments} ${post.comments === 1 ? 'comment' : 'comments'}`);
  if (post.shares > 0) out.push(lang === 'el' ? `${post.shares} ${post.shares === 1 ? 'κοινοποίηση' : 'κοινοποιήσεις'}` : `${post.shares} ${post.shares === 1 ? 'share' : 'shares'}`);
  return out;
}

/**
 * The foot of every post, on /feed, on Home's wall and on the post's own
 * page (docs §138, §188, §189): the shared foot, read from the post itself.
 * Like says the post's one word — «Συγχαρητήρια» on a milestone.
 */
export function PostReactions({
  post,
  onLike,
  onBookmark,
  onShare,
  commentsOpen,
  onToggleComments,
  className,
}: {
  post: FeedPost;
  onLike: () => void;
  onBookmark: () => void;
  onShare: () => void;
  commentsOpen: boolean;
  onToggleComments: () => void;
  className?: string;
}) {
  return (
    <SocialFoot
      subject={{ kind: 'post', id: post.id }}
      word={postWord(post)}
      reactions={post.likes}
      reacted={post.isLiked}
      comments={post.comments}
      shares={post.shares}
      views={post.views ?? null}
      saved={post.isBookmarked}
      onReact={onLike}
      onSave={onBookmark}
      onShare={onShare}
      commentsOpen={commentsOpen}
      onToggleComments={onToggleComments}
      saveNoun={{ en: 'post', el: 'ανάρτηση' }}
      className={className}
    />
  );
}
