'use client';

import { Bookmark, Heart, MessageCircle, Share2 } from 'lucide-react';
import { BilingualText } from '@/components/common/BilingualText';
import { CardFoot } from '@/components/common/CardAnatomy';
import { FactLine } from '@/components/common/FactLine';
import { Button } from '@/components/ui/button';
import type { FeedPost } from '@/lib/api';
import { bilingualAria } from '@/lib/i18n/format';
import { cn } from '@/lib/utils';

/** A post's counts as the reader says them, each only when there is one. */
export function postCounts(post: Pick<FeedPost, 'likes' | 'comments' | 'shares'>, lang: 'en' | 'el'): string[] {
  const out: string[] = [];
  if (post.likes > 0) out.push(lang === 'el' ? `${post.likes} μου αρέσει` : `${post.likes} ${post.likes === 1 ? 'like' : 'likes'}`);
  if (post.comments > 0) out.push(lang === 'el' ? `${post.comments} ${post.comments === 1 ? 'σχόλιο' : 'σχόλια'}` : `${post.comments} ${post.comments === 1 ? 'comment' : 'comments'}`);
  if (post.shares > 0) out.push(lang === 'el' ? `${post.shares} ${post.shares === 1 ? 'κοινοποίηση' : 'κοινοποιήσεις'}` : `${post.shares} ${post.shares === 1 ? 'share' : 'shares'}`);
  return out;
}

/**
 * The foot of every post, on /feed and on Home's wall alike (docs §138,
 * §188): who answered — «47 μου αρέσει · 12 σχόλια», the counts that are
 * there, never a "0 shares" — and under it the four verbs, each with its own
 * quiet tint on hover (§137). Always two lines, the verbs' words on the
 * text's own edge: side by side they fitted one card and wrapped on the
 * next, so no two posts read alike. Like and Save say whether they are on
 * (`aria-pressed`); Comment opens the conversation under the post.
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
  const en = postCounts(post, 'en');
  const el = postCounts(post, 'el');
  return (
    <CardFoot
      className={cn('flex-col !items-start gap-y-1', className)}
      meta={en.length ? (
        <span data-post-counts="">
          <FactLine items={en.map((count, i) => <BilingualText key={count} en={count} el={el[i]} compact />)} />
        </span>
      ) : undefined}
    >
      {/* The first word starts where the text does: the buttons' own
          padding stands outside that edge. */}
      <div className="-ms-3 flex flex-wrap items-center gap-1" data-post-verbs="">
      <Button
        variant="ghost"
        size="sm"
        onClick={onLike}
        aria-pressed={post.isLiked}
        className={cn('rounded-full hover:bg-status-accent-bg hover:text-status-accent', post.isLiked && 'text-status-accent')}
      >
        <Heart className={cn('icon-sm mr-1', post.isLiked && 'fill-current')} aria-hidden="true" />
        <BilingualText en="Like" el="Μου αρέσει" compact />
      </Button>
      <Button
        variant="ghost"
        size="sm"
        aria-expanded={commentsOpen}
        onClick={onToggleComments}
        className={cn('rounded-full hover:bg-status-info-bg hover:text-status-info', commentsOpen && 'text-status-info')}
      >
        <MessageCircle className="icon-sm mr-1" aria-hidden="true" />
        <BilingualText en="Comment" el="Σχόλιο" compact />
      </Button>
      <Button
        variant="ghost"
        size="sm"
        onClick={onShare}
        className="rounded-full hover:bg-status-neutral-bg hover:text-status-neutral"
      >
        <Share2 className="icon-sm mr-1" aria-hidden="true" />
        <BilingualText en="Share" el="Κοινοποίηση" compact />
      </Button>
      <Button
        variant="ghost"
        size="sm"
        onClick={onBookmark}
        className={cn('rounded-full hover:bg-status-warning-bg hover:text-status-warning', post.isBookmarked && 'text-status-warning')}
        // The name carries the word on the button ("Save"); it was
        // "Bookmark post", which a voice user saying "Save" never reached.
        aria-label={
          post.isBookmarked
            ? bilingualAria('Saved — remove from saved', 'Αποθηκευμένη — αφαίρεση από τα αποθηκευμένα')
            : bilingualAria('Save post', 'Αποθήκευση ανάρτησης')
        }
        aria-pressed={post.isBookmarked}
      >
        {/* Words on a wide card, like the three beside it; on a phone the
            mark alone, so the four fit one row. */}
        <Bookmark className={cn('icon-sm sm:hidden', post.isBookmarked && 'fill-current')} aria-hidden="true" />
        <span className="hidden sm:inline"><BilingualText en="Save" el="Αποθήκευση" compact /></span>
      </Button>
      </div>
    </CardFoot>
  );
}
