'use client';

import { useId, useState, type ReactNode } from 'react';
import { useInfiniteQuery, useMutation, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { EyeOff, Eye, Loader2, Pencil, Send, Trash2 } from 'lucide-react';
import { BilingualText } from '@/components/common/BilingualText';
import { CardMoreMenu, type CardMoreItem } from '@/components/common/CardMoreMenu';
import { RelativeTime } from '@/components/common/RelativeTime';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { MentionField } from '@/components/social/MentionField';
import { PostText } from '@/components/social/PostText';
import { toDisplay, toStored, type Mention } from '@/lib/mentions';
import { useStoredUser } from '@/hooks/useStoredUser';
import { bilingualAria } from '@/lib/i18n/format';
import { useBilingualString } from '@/lib/i18n/LanguagePreferenceContext';
import { qk } from '@/lib/query-keys';
import { roleTone } from '@/lib/role-tone';
import {
  COMMENT_WORD_COPY,
  addSocialComment,
  commentLikeCount,
  deleteSocialComment,
  editSocialComment,
  hideSocialComment,
  likeSocialComment,
  listSocialComments,
  socialKey,
  type CommentWord,
  type SocialComment,
  type SocialSubject,
  type SocialThread,
} from '@/lib/social';
import { cn, formatRelativeTime, initialsOf } from '@/lib/utils';

const LIMIT = 2000;

type Pages = InfiniteData<SocialThread, string | undefined>;

/** Every comment in the loaded pages, changed by `patch` (a reply inside its comment). */
function mapComments(data: Pages | undefined, patch: (c: SocialComment) => SocialComment | null): Pages | undefined {
  if (!data) return data;
  const walk = (list: SocialComment[]): SocialComment[] => list.flatMap((c) => {
    const next = patch(c);
    return next ? [{ ...next, replies: walk(next.replies ?? []) }] : [];
  });
  return { ...data, pages: data.pages.map((p) => ({ ...p, comments: walk(p.comments) })) };
}

/**
 * The field the conversation is written in: the composer's soft fill, never
 * a frame (§172). Enter alone starts a new line; Ctrl+Enter (⌘+Enter) sends,
 * as does the button. A failed send keeps what was written and says so.
 */
function CommentField({ placeholder, label, busy, failed, initial = '', autoFocus, onSend, onCancel, sendLabel }: {
  placeholder: { en: string; el: string };
  label: { en: string; el: string };
  busy: boolean;
  failed: string | null;
  initial?: string;
  autoFocus?: boolean;
  onSend: (text: string) => Promise<boolean>;
  onCancel?: () => void;
  sendLabel?: { en: string; el: string };
}) {
  const me = useStoredUser();
  const sayOne = useBilingualString();
  // A stored comment opens with its names as the reader writes them (docs §190).
  const [start] = useState(() => toDisplay(initial));
  const [text, setText] = useState(start.text);
  const [mentions, setMentions] = useState<Mention[]>(start.mentions);
  const fieldId = useId();
  const errorId = `${fieldId}-error`;
  const send = async () => {
    const content = toStored(text.trim(), mentions);
    if (!content || busy) return;
    if (await onSend(content)) { setText(''); setMentions([]); }
  };
  return (
    <div className="space-y-1.5">
      <form className="flex items-end gap-2.5" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <Avatar className="h-8 w-8 shrink-0">
          <AvatarImage src={me?.avatarUrl ?? undefined} alt="" />
          <AvatarFallback className={cn('text-xs font-semibold', roleTone(me?.role))}>{me?.displayName ? initialsOf(me.displayName) : 'ME'}</AvatarFallback>
        </Avatar>
        <label htmlFor={fieldId} className="sr-only">{bilingualAria(label.en, label.el)}</label>
        <div className="min-w-0 flex-1">
        <MentionField
          id={fieldId}
          rows={1}
          value={text}
          maxLength={LIMIT}
          autoFocus={autoFocus}
          onValueChange={setText}
          mentions={mentions}
          onMentionsChange={setMentions}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void send(); }
            if (e.key === 'Escape' && onCancel) { e.preventDefault(); onCancel(); }
          }}
          aria-describedby={failed ? errorId : undefined}
          placeholder={sayOne(placeholder.en, placeholder.el)}
          className="min-h-[36px] w-full resize-none rounded-[18px] border-0 bg-muted/60 px-4 py-2 transition-colors hover:bg-muted/80 focus-visible:bg-muted/50"
        />
        </div>
        <Button
          type="submit"
          size="icon"
          variant="ghost"
          disabled={!text.trim() || busy}
          aria-busy={busy || undefined}
          aria-label={bilingualAria(sendLabel?.en ?? 'Post comment', sendLabel?.el ?? 'Δημοσίευση σχολίου')}
          className="shrink-0 rounded-full text-primary-accessible"
          data-keep-icon=""
        >
          {busy ? <Loader2 className="icon-sm animate-spin" aria-hidden="true" /> : <Send className="icon-sm" aria-hidden="true" />}
        </Button>
      </form>
      {onCancel ? (
        <p className="ps-[2.625rem] text-xs text-muted-foreground">
          <button type="button" className="font-medium hover:text-foreground" onClick={onCancel}><BilingualText en="Cancel" el="Άκυρο" compact /></button>
        </p>
      ) : null}
      {failed ? (
        <p id={errorId} role="alert" className="ps-[2.625rem] text-xs text-destructive-accessible">
          <BilingualText en={`${failed} What you wrote is still here.`} el="Δεν δημοσιεύτηκε. Ό,τι γράψατε παραμένει εδώ." compact wrap />
        </p>
      ) : null}
    </div>
  );
}

function CommentRow({ comment, word, moderator, canWrite, reply, onReply, onLike, onEdit, onDelete, onHide }: {
  comment: SocialComment;
  word: CommentWord;
  moderator: boolean;
  canWrite: boolean;
  /** A reply sits under its comment, a notch in. */
  reply?: boolean;
  onReply?: () => void;
  onLike: () => void;
  onEdit: (content: string) => Promise<boolean>;
  onDelete: () => void;
  onHide: (hidden: boolean) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [editFailed, setEditFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const likes = comment.likes > 0 ? commentLikeCount(word, comment.likes) : null;
  const wordCopy = COMMENT_WORD_COPY[word];
  const menu: CardMoreItem[] = [
    ...(comment.mine ? [
      { key: 'edit', en: 'Edit', el: 'Επεξεργασία', icon: Pencil, onSelect: () => { setEditFailed(null); setEditing(true); } },
      { key: 'delete', en: 'Delete', el: 'Διαγραφή', icon: Trash2, onSelect: onDelete, destructive: true },
    ] : []),
    ...(moderator && !comment.mine ? [
      comment.hidden
        ? { key: 'show', en: 'Show again', el: 'Επανεμφάνιση', icon: Eye, onSelect: () => onHide(false) }
        : { key: 'hide', en: 'Hide from everyone', el: 'Απόκρυψη από όλους', icon: EyeOff, onSelect: () => onHide(true) },
    ] : []),
  ];
  return (
    <div className="flex gap-2.5" data-post-comment="" data-social-comment={reply ? 'reply' : 'comment'}>
      <Avatar className={cn('shrink-0', reply ? 'h-7 w-7' : 'h-8 w-8')}>
        <AvatarImage src={comment.author?.avatarUrl ?? undefined} alt="" />
        <AvatarFallback className={cn('text-xs font-semibold', roleTone(comment.author?.role ?? undefined))}>{initialsOf(comment.author?.displayName)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        {editing ? (
          <CommentField
            initial={comment.content}
            autoFocus
            busy={busy}
            failed={editFailed}
            label={{ en: 'Edit your comment', el: 'Επεξεργασία του σχολίου σας' }}
            placeholder={{ en: 'Your comment…', el: 'Το σχόλιό σας…' }}
            sendLabel={{ en: 'Save the comment', el: 'Αποθήκευση σχολίου' }}
            onCancel={() => setEditing(false)}
            onSend={async (text) => {
              setBusy(true);
              const ok = await onEdit(text);
              setBusy(false);
              if (ok) setEditing(false);
              else setEditFailed("Couldn't save the change.");
              return ok;
            }}
          />
        ) : (
          <>
            <div className={cn('flex items-start gap-1 rounded-2xl bg-muted/60 px-3 py-2', comment.hidden && 'opacity-70')}>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline gap-x-2 text-xs">
                  <a href={`/profiles/${comment.author.id}`} className="font-medium text-foreground transition-colors hover:text-primary-accessible">{comment.author.displayName}</a>
                  <span className="text-muted-foreground"><RelativeTime date={comment.createdAt} format={formatRelativeTime} /></span>
                  {comment.editedAt ? <span className="text-muted-foreground"><BilingualText en="edited" el="επεξεργάστηκε" compact /></span> : null}
                  {comment.hidden ? (
                    <span className="text-muted-foreground" data-social-hidden="">
                      <BilingualText en={comment.mine ? 'hidden by the author' : 'hidden from others'} el={comment.mine ? 'κρυμμένο από τον συντάκτη' : 'κρυμμένο από τους άλλους'} compact />
                    </span>
                  ) : null}
                </p>
                <PostText text={comment.content} className="card-body text-foreground" />
              </div>
              {menu.length ? <CardMoreMenu name={bilingualAria('comment', 'σχόλιο')} items={menu} className="-me-1.5 -mt-0.5 h-7 w-7 rounded-full" /> : null}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 ps-3 pt-0.5 text-xs text-muted-foreground">
              {/* The word and how many said it, one control: «Μου αρέσει · 2»;
                  the whole sentence is its title («2 το βρήκαν χρήσιμο»). */}
              <button
                type="button"
                onClick={onLike}
                aria-pressed={comment.liked}
                title={likes ? bilingualAria(likes.en, likes.el) : undefined}
                className={cn('font-medium transition-colors hover:text-status-accent', comment.liked && 'text-status-accent')}
                data-social-comment-like={word}
              >
                <BilingualText en={wordCopy.en} el={wordCopy.el} compact />
                {comment.likes > 0 ? <span className="tabular-nums" data-social-comment-likes=""> · {comment.likes}</span> : null}
              </button>
              {onReply && canWrite ? (
                <button type="button" onClick={onReply} className="font-medium transition-colors hover:text-foreground">
                  <BilingualText en="Reply" el="Απάντηση" compact />
                </button>
              ) : null}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * The conversation under anything the wall shows (docs §188, §189): a
 * post, an update, a need, an event, a programme, a group post. Thirty
 * comments at a time, oldest first, each with its replies a notch in (one
 * level, as LinkedIn); «Μου αρέσει» on each — «Χρήσιμο» under a question;
 * the writer edits or deletes their own; whoever wrote what it answers can
 * hide a comment from everyone else. «Περισσότερα σχόλια» reads on.
 */
export function SocialComments({ subject, total, onCountChange, header, className }: {
  subject: SocialSubject;
  /** The count the foot shows, to say how many are not listed yet. */
  total?: number;
  /** A comment added (+1) or taken away (−n), for the counts shown elsewhere. */
  onCountChange?: (delta: number) => void;
  header?: ReactNode;
  className?: string;
}) {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const { error: showError } = useToast();
  const key = qk('social', 'comments', socialKey(subject));
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [replyFailed, setReplyFailed] = useState<string | null>(null);

  const thread = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) => listSocialComments(subject, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (last.hasMore ? last.comments.at(-1)?.id : undefined),
    staleTime: 30_000,
    retry: 0,
  });
  const first = thread.data?.pages[0];
  const word: CommentWord = first?.word ?? 'like';
  const moderator = Boolean(first?.canModerate);
  const canWrite = first?.canWrite ?? true;
  const comments = thread.data?.pages.flatMap((p) => p.comments) ?? [];
  const shown = comments.reduce((n, c) => n + 1 + c.replies.filter((r) => !r.hidden).length - (c.hidden ? 1 : 0), 0);
  const counted = total ?? first?.total ?? 0;

  const patch = (fn: (c: SocialComment) => SocialComment | null) => queryClient.setQueryData<Pages>(key, (old) => mapComments(old, fn));

  const add = useMutation({
    mutationFn: ({ content, parentId }: { content: string; parentId?: string | null }) => addSocialComment(subject, content, parentId),
  });

  const send = async (content: string, parentId?: string | null): Promise<boolean> => {
    const setErr = parentId ? setReplyFailed : setFailed;
    setErr(null);
    try {
      const { comment } = await add.mutateAsync({ content, parentId });
      queryClient.setQueryData<Pages>(key, (old) => {
        if (!old) return old;
        if (comment.parentId) return mapComments(old, (c) => (c.id === comment.parentId ? { ...c, replies: [...c.replies, comment] } : c));
        const pages = [...old.pages];
        const last = pages[pages.length - 1];
        pages[pages.length - 1] = { ...last, comments: [...last.comments, { ...comment, replies: [] }], total: last.total + 1 };
        return { ...old, pages };
      });
      onCountChange?.(1);
      if (parentId) setReplyTo(null);
      return true;
    } catch (err) {
      setErr(`Couldn't post the comment${err instanceof Error && err.message ? `: ${err.message}.` : '.'}`);
      return false;
    }
  };

  const like = async (c: SocialComment) => {
    const flip = (x: SocialComment) => (x.id === c.id ? { ...x, liked: !x.liked, likes: Math.max(0, x.likes + (x.liked ? -1 : 1)) } : x);
    patch(flip);
    try {
      const r = await likeSocialComment(c.id);
      patch((x) => (x.id === c.id ? { ...x, liked: r.liked, likes: r.likes } : x));
    } catch (err) {
      patch(flip);
      showError('Could not record the reaction', err instanceof Error ? err.message : 'Please try again');
    }
  };

  const edit = async (c: SocialComment, content: string): Promise<boolean> => {
    try {
      const { comment } = await editSocialComment(c.id, content);
      patch((x) => (x.id === c.id ? { ...x, content: comment.content, editedAt: comment.editedAt } : x));
      return true;
    } catch {
      return false;
    }
  };

  const remove = async (c: SocialComment) => {
    const ok = await confirm({
      title: <BilingualText en="Delete this comment?" el="Διαγραφή αυτού του σχολίου;" compact />,
      description: c.replies.length
        ? <BilingualText en="Its replies go with it." el="Φεύγουν μαζί και οι απαντήσεις του." wrap />
        : undefined,
      confirmLabel: <BilingualText en="Delete comment" el="Διαγραφή σχολίου" compact secondaryClassName="text-destructive-foreground" />,
      variant: 'destructive',
    });
    if (!ok) return;
    try {
      const { removed } = await deleteSocialComment(c.id);
      patch((x) => (x.id === c.id ? null : x));
      onCountChange?.(-(c.hidden ? Math.max(0, removed - 1) : removed));
    } catch (err) {
      showError('Could not delete the comment', err instanceof Error ? err.message : 'Please try again');
    }
  };

  const hide = async (c: SocialComment, hidden: boolean) => {
    patch((x) => (x.id === c.id ? { ...x, hidden } : x));
    try {
      await hideSocialComment(c.id, hidden);
      onCountChange?.(hidden ? -1 : 1);
    } catch (err) {
      patch((x) => (x.id === c.id ? { ...x, hidden: !hidden } : x));
      showError(hidden ? 'Could not hide the comment' : 'Could not show the comment again', err instanceof Error ? err.message : 'Please try again');
    }
  };

  const row = (c: SocialComment, reply = false) => (
    <CommentRow
      key={c.id}
      comment={c}
      word={word}
      moderator={moderator}
      canWrite={canWrite}
      reply={reply}
      onReply={reply ? () => setReplyTo(c.parentId) : () => setReplyTo(c.id)}
      onLike={() => void like(c)}
      onEdit={(content) => edit(c, content)}
      onDelete={() => void remove(c)}
      onHide={(h) => void hide(c, h)}
    />
  );

  return (
    <div className={cn('relative z-[2] space-y-3 border-t border-border pt-3', className)} data-post-comments="" data-social-comments="">
      {header}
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
          {comments.map((c) => (
            <li key={c.id} className="space-y-2">
              {row(c)}
              {c.replies?.length || replyTo === c.id ? (
                <div className="space-y-2 ps-10" data-social-replies="">
                  {c.replies.map((r) => row(r, true))}
                  {replyTo === c.id ? (
                    <CommentField
                      autoFocus
                      busy={add.isPending}
                      failed={replyFailed}
                      label={{ en: `Reply to ${c.author.displayName}`, el: `Απάντηση: ${c.author.displayName}` }}
                      placeholder={{ en: 'Write a reply…', el: 'Γράψτε μια απάντηση…' }}
                      sendLabel={{ en: 'Post reply', el: 'Δημοσίευση απάντησης' }}
                      onCancel={() => setReplyTo(null)}
                      onSend={(text) => send(text, c.id)}
                    />
                  ) : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground"><BilingualText en="No comments yet. Be the first to answer." el="Κανένα σχόλιο ακόμη. Απαντήστε πρώτοι." compact wrap /></p>
      )}
      {thread.hasNextPage ? (
        <button
          type="button"
          className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-60"
          onClick={() => void thread.fetchNextPage()}
          disabled={thread.isFetchingNextPage}
          data-social-more=""
        >
          <BilingualText en="More comments" el="Περισσότερα σχόλια" compact />
        </button>
      ) : thread.isSuccess && comments.length > 0 && counted > shown ? (
        <p className="text-xs text-muted-foreground">
          <BilingualText en={`Showing ${shown} of ${counted} comments.`} el={`Εμφανίζονται ${shown} από τα ${counted} σχόλια.`} compact wrap />
        </p>
      ) : null}
      {canWrite ? (
        <CommentField
          busy={add.isPending && !replyTo}
          failed={failed}
          label={{ en: 'Write a comment', el: 'Γράψτε ένα σχόλιο' }}
          placeholder={{ en: 'Write a comment…', el: 'Γράψτε ένα σχόλιο…' }}
          onSend={(text) => send(text, null)}
        />
      ) : (
        <p className="text-xs text-muted-foreground" data-social-join="">
          <BilingualText en="Join the group to answer here." el="Γίνετε μέλος της ομάδας για να απαντήσετε εδώ." compact wrap />
        </p>
      )}
    </div>
  );
}
