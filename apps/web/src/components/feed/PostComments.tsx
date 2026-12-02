'use client';

import { useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Send } from 'lucide-react';
import { BilingualText } from '@/components/common/BilingualText';
import { RelativeTime } from '@/components/common/RelativeTime';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useStoredUser } from '@/hooks/useStoredUser';
import { addFeedComment, listFeedComments, type FeedComment, type FeedPost } from '@/lib/api';
import { patchFeedPost } from '@/lib/feed-cache';
import { bilingualAria } from '@/lib/i18n/format';
import { useBilingualString } from '@/lib/i18n/LanguagePreferenceContext';
import { qk } from '@/lib/query-keys';
import { roleTone } from '@/lib/role-tone';
import { cn, formatRelativeTime, initialsOf } from '@/lib/utils';

const LIMIT = 2000;

/**
 * The conversation under a post (docs §188), the same on /feed and on Home's
 * wall: the comments, oldest first, each with its writer's face and name,
 * then the reader's own field. Until this round the box said comments were
 * not saved; now they are, and the post's count moves with them everywhere
 * the post is shown.
 *
 * The field is the composer's soft fill, never a frame (§172). Enter on its
 * own starts a new line; Ctrl+Enter (⌘+Enter) sends, as does the button. A
 * failed send keeps what was written and says so beside it.
 */
export function PostComments({ post, onAdded, className }: { post: FeedPost; onAdded?: (comment: FeedComment) => void; className?: string }) {
  const me = useStoredUser();
  const sayOne = useBilingualString();
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const fieldId = useId();
  const errorId = `${fieldId}-error`;
  const key = qk('feed', 'comments', post.id);
  const thread = useQuery({ queryKey: key, queryFn: () => listFeedComments(post.id), staleTime: 30_000, retry: 0 });
  const add = useMutation({
    mutationFn: (content: string) => addFeedComment(post.id, content),
    onSuccess: ({ comment }) => {
      queryClient.setQueryData<{ comments: FeedComment[] }>(key, (old) => ({ comments: [...(old?.comments ?? []), comment] }));
      patchFeedPost(queryClient, post.id, (p) => ({ ...p, comments: p.comments + 1 }));
      setText('');
      onAdded?.(comment);
    },
  });

  const comments = thread.data?.comments ?? [];
  const send = () => {
    const content = text.trim();
    if (!content || add.isPending) return;
    add.mutate(content);
  };
  // Fewer listed than counted: the thread shows its latest 50, and the demo
  // a few of each sample post's — said, not left as a gap.
  const partial = thread.isSuccess && comments.length > 0 && post.comments > comments.length;

  return (
    <div className={cn('relative z-[2] space-y-3 border-t border-border pt-3', className)} data-post-comments="">
      {thread.isLoading ? (
        <div className="space-y-2" aria-hidden="true">
          <Skeleton className="h-10 w-2/3 rounded-xl" />
          <Skeleton className="h-10 w-1/2 rounded-xl" />
        </div>
      ) : thread.isError ? (
        <p className="text-xs text-muted-foreground" role="status">
          <BilingualText en="The comments could not be read just now." el="Τα σχόλια δεν διαβάστηκαν αυτή τη στιγμή." compact wrap />{' '}
          <button type="button" className="font-medium text-foreground underline-offset-4 hover:underline" onClick={() => void thread.refetch()}>
            <BilingualText en="Try again" el="Δοκιμάστε ξανά" compact />
          </button>
        </p>
      ) : comments.length > 0 ? (
        <ul className="space-y-3" aria-label={bilingualAria('Comments', 'Σχόλια')}>
          {comments.map((comment) => (
            <li key={comment.id} className="flex gap-2.5" data-post-comment="">
              <Avatar className="h-8 w-8 shrink-0">
                <AvatarImage src={comment.author.avatarUrl} alt="" />
                <AvatarFallback className={cn('text-xs font-semibold', roleTone(comment.author.role))}>{initialsOf(comment.author.displayName)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1 rounded-2xl bg-muted/60 px-3 py-2">
                <p className="flex flex-wrap items-baseline gap-x-2 text-xs">
                  <a href={`/profiles/${comment.author.id}`} className="font-medium text-foreground transition-colors hover:text-primary-accessible">{comment.author.displayName}</a>
                  <span className="text-muted-foreground"><RelativeTime date={comment.createdAt} format={formatRelativeTime} /></span>
                </p>
                <p className="card-body whitespace-pre-wrap break-words text-foreground">{comment.content}</p>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground"><BilingualText en="No comments yet. Be the first to answer." el="Κανένα σχόλιο ακόμη. Απαντήστε πρώτοι." compact wrap /></p>
      )}
      {partial ? (
        <p className="text-xs text-muted-foreground">
          <BilingualText
            en={`Showing ${comments.length} of ${post.comments} comments.`}
            el={`Εμφανίζονται ${comments.length} από τα ${post.comments} σχόλια.`}
            compact
            wrap
          />
        </p>
      ) : null}
      <form
        className="flex items-end gap-2.5"
        onSubmit={(e) => { e.preventDefault(); send(); }}
      >
        <Avatar className="h-8 w-8 shrink-0">
          <AvatarImage src={me?.avatarUrl ?? undefined} alt="" />
          <AvatarFallback className={cn('text-xs font-semibold', roleTone(me?.role))}>{me?.displayName ? initialsOf(me.displayName) : 'ME'}</AvatarFallback>
        </Avatar>
        <label htmlFor={fieldId} className="sr-only">{bilingualAria('Write a comment', 'Γράψτε ένα σχόλιο')}</label>
        <Textarea
          id={fieldId}
          rows={1}
          value={text}
          maxLength={LIMIT}
          onChange={(e) => { setText(e.target.value); if (add.isError) add.reset(); }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              send();
            }
          }}
          aria-describedby={add.isError ? errorId : undefined}
          placeholder={sayOne('Write a comment…', 'Γράψτε ένα σχόλιο…')}
          className="min-h-[36px] flex-1 resize-none rounded-[18px] border-0 bg-muted/60 px-4 py-2 transition-colors hover:bg-muted/80 focus-visible:bg-muted/50"
        />
        <Button
          type="submit"
          size="icon"
          variant="ghost"
          disabled={!text.trim() || add.isPending}
          aria-busy={add.isPending || undefined}
          aria-label={bilingualAria('Post comment', 'Δημοσίευση σχολίου')}
          className="shrink-0 rounded-full text-primary-accessible"
          data-keep-icon=""
        >
          {add.isPending ? <Loader2 className="icon-sm animate-spin" aria-hidden="true" /> : <Send className="icon-sm" aria-hidden="true" />}
        </Button>
      </form>
      {add.isError ? (
        <p id={errorId} role="alert" className="text-xs text-destructive-accessible">
          <BilingualText
            en={`Couldn't post the comment${add.error instanceof Error && add.error.message ? `: ${add.error.message}` : '.'} What you wrote is still here.`}
            el="Το σχόλιο δεν δημοσιεύτηκε. Ό,τι γράψατε παραμένει εδώ."
            compact
            wrap
          />
        </p>
      ) : null}
    </div>
  );
}
