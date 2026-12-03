'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  MessageCircle,
  MoreHorizontal,
  EyeOff,
  Flag,
  Pencil,
  Trash2,
  UserMinus,
  TrendingUp,
  Sparkles,
  Award,
  Target,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { CardHead } from '@/components/common/CardAnatomy';
import { FactLine } from '@/components/common/FactLine';
import { RelativeTime } from '@/components/common/RelativeTime';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { FEED_SAY_COPY } from '@/components/feed/FeedHiddenLine';
import { PostComments } from '@/components/feed/PostComments';
import { PostMedia } from '@/components/feed/PostMedia';
import { PostEditor } from '@/components/feed/PostEditor';
import { PostReactions } from '@/components/feed/PostReactions';
import { PostText } from '@/components/social/PostText';
import { useOwnPost } from '@/hooks/useOwnPost';
import { useStoredUser } from '@/hooks/useStoredUser';
import { roleRing, roleTone } from '@/lib/role-tone';
import { BilingualText } from '@/components/common/BilingualText';
import { bilingualAria } from '@/lib/i18n/format';
import { feedReason } from '@/lib/feed-reasons';
import { cn } from '@/lib/utils';
import type { FeedPost } from '@/lib/api';

type PostType = FeedPost['type'];

/** Who a post is for, said on the card when it is narrower than everyone (docs §190). */
export const AUDIENCE_COPY: Record<string, { en: string; el: string }> = {
  connections_only: { en: 'Connections', el: 'Συνδέσεις' },
  tenant_only: { en: 'Members of the space', el: 'Μέλη του φορέα' },
  private: { en: 'Only me', el: 'Μόνο εγώ' },
};

/** The marks a post carries after its time: edited, and its audience when narrower. */
export function postMarks(post: Pick<FeedPost, 'editedAt' | 'visibility'>): Array<{ key: string; en: string; el: string }> {
  const out: Array<{ key: string; en: string; el: string }> = [];
  if (post.editedAt) out.push({ key: 'edited', en: 'edited', el: 'επεξεργάστηκε' });
  const audience = post.visibility ? AUDIENCE_COPY[post.visibility] : undefined;
  if (audience) out.push({ key: 'audience', ...audience });
  return out;
}

export const POST_TYPE_CONFIG: Record<PostType, { icon: typeof Target; color: string; label: string; labelEl: string }> = {
  update: { icon: Sparkles, color: 'text-primary-accessible', label: 'Update', labelEl: 'Ενημέρωση' },
  milestone: { icon: Target, color: 'text-status-success', label: 'Milestone', labelEl: 'Ορόσημο' },
  question: { icon: MessageCircle, color: 'text-status-warning', label: 'Question', labelEl: 'Ερώτηση' },
  announcement: { icon: TrendingUp, color: 'text-status-accent', label: 'Announcement', labelEl: 'Ανακοίνωση' },
  achievement: { icon: Award, color: 'text-status-accent', label: 'Achievement', labelEl: 'Επίτευγμα' },
};

/**
 * The one post card (docs §138): the feed's card, now shared. The page owns
 * the post's state and every action; the card draws the post and asks for
 * the action.
 *
 * The anatomy is the card pattern (CardHead/CardFoot): the author's mark and
 * name, their headline under it and the kind and time as a caption; the
 * post, its tags and a foot with the counts and the actions all start on
 * the mark's left edge. `id`/`tabIndex`/`data-linked` let a permalink land
 * on the card and ring it.
 *
 * The post's pictures and link sit under its words, and the foot and the
 * conversation are the same parts Home's wall uses (`PostReactions`,
 * `PostComments`, docs §188): comments are stored now, so the box takes
 * them. The menu says the reader's two choices about what they see, beside
 * Report.
 */
export function PostCard({
  post,
  onLike,
  onBookmark,
  onComment,
  onShare,
  onView,
  onReport,
  onNotInterested,
  onLessFromMember,
  defaultCommentsOpen = false,
  onDeleted,
}: {
  post: FeedPost;
  /** Told when its author deleted it (docs §190): the post page goes back to the feed. */
  onDeleted?: () => void;
  /** The post's own page opens its conversation (docs §189). */
  defaultCommentsOpen?: boolean;
  onLike: () => void;
  onBookmark: () => void;
  /** Told when the reader adds a comment (the post's count already moved). */
  onComment?: () => void;
  onShare: () => void;
  onView?: () => void;
  /** Opens the report dialog for the post's author. */
  onReport: () => void;
  /** Hides the post for the reader (docs §188); absent on their own post. */
  onNotInterested?: () => void;
  /** Fewer posts from its author (docs §188); absent on their own post. */
  onLessFromMember?: () => void;
}) {
  const [showComments, setShowComments] = useState(defaultCommentsOpen);
  const [editing, setEditing] = useState(false);
  const me = useStoredUser();
  const own = Boolean(post.author?.id) && (post.author?.id === me?.id || post.author?.id === 'me');
  const ownPost = useOwnPost();
  const config = POST_TYPE_CONFIG[post.type] ?? POST_TYPE_CONFIG.update;

  // Track view when component mounts
  useEffect(() => {
    onView?.();
    // Record a view once per post, not whenever the parent callback identity changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [post.id]);

  const initials = (post.author?.displayName ?? '')
    .split(' ')
    .map((n) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <Card
      id={`post-${post.id}`}
      tabIndex={-1}
      className="card-interactive scroll-mt-24 transition-colors hover:border-primary/20 focus:outline-none data-[linked=true]:ring-2 data-[linked=true]:ring-primary [container-type:inline-size]"
    >
      <CardContent className="space-y-3">
        {/* The card reads as eight equal widths (`.card-eighths`), like the
            scout proposal's: the author's identity holds the first two; the
            post's zone holds the rest — its meta row (kind · time · match at
            the left, the actions menu at the right) runs to the card's edge
            while the post text itself is bound to the middle five eighths. */}
        <div className="card-eighths">
          <div className="eighths-head space-y-3">
            <CardHead
              mark={(
                /* The author's ring and tint name their role's family (B2.2). */
                <Avatar className={cn('h-10 w-10', roleRing(post.author?.role))}>
                  <AvatarImage src={post.author?.avatarUrl} alt="" />
                  <AvatarFallback className={cn('font-semibold', roleTone(post.author?.role))}>
                    {initials}
                  </AvatarFallback>
                </Avatar>
              )}
              title={(
                <a href={`/profiles/${post.author?.id}`} className="transition-colors hover:text-primary-accessible">
                  {post.author?.displayName}
                </a>
              )}
              subtitle={post.author?.headline || undefined}
            />
          </div>
          <div className="eighths-zone">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {/* Computed in an effect, not during render: the server's "now" is
                  not the browser's, and the two disagreeing is what made this page
                  fail hydration on every load. */}
              <FactLine
                items={[
                  <span key="kind" className={config.color}><BilingualText en={config.label} el={config.labelEl} compact /></span>,
                  <RelativeTime key="time" date={post.createdAt} />,
                  ...postMarks(post).map((m) => <span key={m.key} data-post-mark={m.key}><BilingualText en={m.en} el={m.el} compact /></span>),
                  post.personalizationScore ? (
                    <BilingualText key="match" en={`${Math.round(post.personalizationScore * 100)}% match`} el={`${Math.round(post.personalizationScore * 100)}% ταίριασμα`} compact />
                  ) : null,
                ]}
              />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={bilingualAria('Open post actions', 'Άνοιγμα ενεργειών δημοσίευσης')}>
                    <MoreHorizontal className="icon-sm" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {/* "Bookmark" and "Copy Link" were here too: the same Save and
                      Share as the buttons at the foot of this card (docs §88).
                      The reader's two choices about what they see come first
                      (docs §188), then Report. The author's own post offers
                      Edit and Delete instead (docs §190). */}
                  {own ? (
                    <>
                      <DropdownMenuItem className="gap-2" onSelect={() => setEditing(true)}>
                        <span data-keep-icon=""><Pencil className="icon-sm" aria-hidden="true" /></span>
                        <BilingualText en="Edit" el="Επεξεργασία" compact />
                      </DropdownMenuItem>
                      <DropdownMenuItem className="gap-2 text-destructive-accessible" onSelect={() => void ownPost.remove(post).then((done) => { if (done) onDeleted?.(); })}>
                        <span data-keep-icon=""><Trash2 className="icon-sm" aria-hidden="true" /></span>
                        <BilingualText en="Delete" el="Διαγραφή" compact />
                      </DropdownMenuItem>
                    </>
                  ) : null}
                  {!own && onNotInterested ? (
                    <DropdownMenuItem className="gap-2" onSelect={onNotInterested}>
                      <span data-keep-icon=""><EyeOff className="icon-sm" aria-hidden="true" /></span>
                      <BilingualText en={FEED_SAY_COPY.not_interested.menu.en} el={FEED_SAY_COPY.not_interested.menu.el} compact />
                    </DropdownMenuItem>
                  ) : null}
                  {!own && onLessFromMember ? (
                    <DropdownMenuItem className="gap-2" onSelect={onLessFromMember}>
                      <span data-keep-icon=""><UserMinus className="icon-sm" aria-hidden="true" /></span>
                      <BilingualText en={FEED_SAY_COPY.less_from_member.menu.en} el={FEED_SAY_COPY.less_from_member.menu.el} compact />
                    </DropdownMenuItem>
                  ) : null}
                  {own ? null : (
                    <DropdownMenuItem className="text-status-danger" onSelect={onReport}>
                      <Flag className="icon-sm mr-2" aria-hidden="true" />
                      <BilingualText en="Report" el="Αναφορά" compact />
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            {(post.relevanceReasons?.length ?? 0) > 0 && (
              <p className="text-xs text-muted-foreground">
                <span className="font-medium"><BilingualText en="Why you're seeing this" el="Γιατί το βλέπετε" compact />:</span>{' '}
                {/* The API's reasons are English; their Greek lives in feed-reasons (docs §173). */}
                <BilingualText
                  en={(post.relevanceReasons ?? []).map((r) => feedReason(r).en).join(', ')}
                  el={(post.relevanceReasons ?? []).map((r) => feedReason(r).el).join(', ')}
                />
              </p>
            )}
            {/* `.eighths-text`: the post's five eighths are the zone's own
                columns (3–7 of the card's eight), so the bound is a column
                line, not a percentage approximation of one. */}
            {/* #topics, @names and web addresses can be followed (docs §190);
                its author changes the words in place. */}
            {editing ? (
              <PostEditor post={post} onDone={() => setEditing(false)} className="eighths-text" />
            ) : (
              <PostText text={post.content} className="eighths-text card-body text-foreground first-letter:uppercase" />
            )}
            {/* Its pictures and link, where the post is read (docs §188). */}
            <PostMedia images={post.images} link={post.link} className="eighths-text" />
          </div>
          {(post.tags?.length ?? 0) > 0 && (
            /* Tags read as one dotted-facts row under the columns — the card's
               facts row, from the left edge, not a stacked list. */
            <div className="card-eighths-facts">
              <FactLine items={(post.tags ?? []).map((tag) => (
                <Link key={tag} href={`/feed?tag=${encodeURIComponent(tag)}`} className="transition-colors hover:text-primary-accessible" data-post-tag="">#{tag}</Link>
              ))} />
            </div>
          )}
        </div>

        {/* The counts at the left of the foot, the actions at its right: the
            same foot as on Home's wall (docs §188). */}
        <PostReactions
          post={post}
          onLike={onLike}
          onBookmark={onBookmark}
          onShare={onShare}
          commentsOpen={showComments}
          onToggleComments={() => setShowComments(!showComments)}
        />

        {/* The conversation, stored (docs §188). */}
        {showComments ? <PostComments post={post} onAdded={() => onComment?.()} /> : null}
      </CardContent>
    </Card>
  );
}

// Post skeleton for loading
export function PostCardSkeleton() {
  return (
    <Card>
      <CardContent className="pt-5">
        <div className="flex items-start gap-3">
          <div className="h-11 w-11 rounded-full bg-secondary animate-pulse" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-32 bg-secondary rounded animate-pulse" />
            <div className="h-3 w-48 bg-secondary rounded animate-pulse" />
          </div>
          <div className="h-6 w-20 bg-secondary rounded-full animate-pulse" />
        </div>
        <div className="mt-4 space-y-2">
          <div className="h-4 w-full bg-secondary rounded animate-pulse" />
          <div className="h-4 w-3/4 bg-secondary rounded animate-pulse" />
          <div className="h-4 w-1/2 bg-secondary rounded animate-pulse" />
        </div>
        <div className="mt-4 pt-3 border-t border-border flex gap-4">
          <div className="h-8 w-16 bg-secondary rounded animate-pulse" />
          <div className="h-8 w-16 bg-secondary rounded animate-pulse" />
          <div className="h-8 w-12 bg-secondary rounded animate-pulse" />
        </div>
      </CardContent>
    </Card>
  );
}
