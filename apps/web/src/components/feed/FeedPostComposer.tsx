'use client';

import { useId, useState } from 'react';
import { Award, Image as ImageIcon, Link2, MessageCircle, Send, Sparkles, Target, TrendingUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { WithDisabledReason } from '@/components/common/UnavailableButton';
import { Card, CardContent } from '@/components/ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Textarea } from '@/components/ui/textarea';
import { BilingualText } from '@/components/common/BilingualText';
import { FormDraftNotice } from '@/components/common/FormDraftNotice';
import { bilingualAria } from '@/lib/i18n/format';
import { cn, initialsOf } from '@/lib/utils';
import { roleTone } from '@/lib/role-tone';
import { useBilingualString } from '@/lib/i18n/LanguagePreferenceContext';
import { useStoredUser } from '@/hooks/useStoredUser';
import { useFormDraft } from '@/lib/form-draft';

export type FeedPostType = 'update' | 'milestone' | 'question' | 'announcement' | 'achievement';

// Each type's icon sits in its own quiet tinted well (docs §137): news
// info, a milestone success, a question warning, word-of-mouth accent.
const TYPES: { type: FeedPostType; icon: typeof Sparkles; color: string; well: string; en: string; el: string }[] = [
  { type: 'update', icon: Sparkles, color: 'text-status-info', well: 'bg-status-info-bg', en: 'Update', el: 'Ενημέρωση' },
  { type: 'milestone', icon: Target, color: 'text-status-success', well: 'bg-status-success-bg', en: 'Milestone', el: 'Ορόσημο' },
  { type: 'question', icon: MessageCircle, color: 'text-status-warning', well: 'bg-status-warning-bg', en: 'Question', el: 'Ερώτηση' },
  { type: 'announcement', icon: TrendingUp, color: 'text-status-accent', well: 'bg-status-accent-bg', en: 'Announcement', el: 'Ανακοίνωση' },
  { type: 'achievement', icon: Award, color: 'text-status-accent', well: 'bg-status-accent-bg', en: 'Achievement', el: 'Επίτευγμα' },
];

type Props = {
  /** Page callback. May be sync or async; a throw or rejection keeps the draft. */
  onPost: (content: string, type: FeedPostType) => void | Promise<void>;
};

export function FeedPostComposer({ onPost }: Props) {
  // The writer's own picture beside the field (the demo's is Alex's).
  const me = useStoredUser();
  const sayOne = useBilingualString();
  const [content, setContent] = useState('');
  const [postType, setPostType] = useState<FeedPostType>('update');
  const [isExpanded, setIsExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const errorId = `${useId()}-error`;

  // The assistant's draft_post fills the words and the kind; nothing is
  // posted until the member presses Post (docs §173).
  const draft = useFormDraft('post', (fields) => {
    if (typeof fields.content === 'string') setContent(fields.content);
    if (typeof fields.type === 'string' && TYPES.some((t) => t.type === fields.type)) setPostType(fields.type as FeedPostType);
    setIsExpanded(true);
    setFailed(false);
  });

  const handleSubmit = async () => {
    if (!content.trim() || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await onPost(content, postType);
      setContent('');
      setIsExpanded(false);
      draft.dismiss();
    } catch (error) {
      console.error('Failed to post:', error);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    // The writer's mark beside the field; the type, attachments and Post sit
    // under it on the card's own edge, not indented beside the avatar.
    <Card>
      {/* A slim bar at rest: the line and its face, 16px above and below
          (docs §174). `!` because .card-comfortable outranks a plain p-*. */}
      <CardContent className="space-y-3 sm:!py-4">
        <div className="flex gap-3">
          {/* The writer's avatar wears their role's ring and tint, as on
              every person card (B2.2). */}
          <Avatar className="h-10 w-10 shrink-0">
            <AvatarImage src={me?.avatarUrl ?? undefined} alt="" />
            <AvatarFallback className={cn('font-semibold', roleTone(me?.role))}>{me?.displayName ? initialsOf(me.displayName) : 'ME'}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <Textarea
              aria-label={bilingualAria('Write a post', 'Σύνταξη δημοσίευσης')}
              placeholder={sayOne('Share an update, ask a question, or celebrate a milestone…', 'Μοιραστείτε νέα, κάντε μια ερώτηση ή γιορτάστε ένα ορόσημο…')}
              value={content}
              onChange={(e) => { setContent(e.target.value); if (failed) setFailed(false); }}
              onFocus={() => setIsExpanded(true)}
              aria-describedby={failed ? errorId : undefined}
              // One line at rest (two on a phone, where the invitation
              // wraps), a writing area once opened.
              rows={isExpanded ? 3 : 1}
              className={cn(
                // A field found by its soft fill, never a frame (docs §172,
                // §173): one pill beside the face at rest, a writing area once
                // opened. The caret is the focus cue.
                'resize-none border-0 bg-muted/60 px-4 py-2.5 transition-colors hover:bg-muted/80 focus-visible:bg-muted/50',
                isExpanded ? 'min-h-[100px] rounded-2xl' : 'min-h-[40px] rounded-[20px] max-sm:min-h-[62px]',
              )}
            />
          </div>
        </div>

        {/* The words just above are what was asked for: the notice says
            only that nothing is posted yet (docs §173). */}
        <FormDraftNotice filled={draft.filled} onDismiss={draft.dismiss} />

        {failed && (
          <p id={errorId} role="alert" className="text-sm text-destructive-accessible">
            <BilingualText
              en="Couldn't post. Your draft is still here, so you can try again."
              el="Η δημοσίευση απέτυχε. Το προσχέδιό σας παραμένει, ώστε να δοκιμάσετε ξανά."
              wrap
            />
          </p>
        )}

        {isExpanded && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <div className="flex min-w-0 flex-wrap gap-1" role="group" aria-label={bilingualAria('Post type', 'Τύπος δημοσίευσης')}>
              {TYPES.map(({ type, icon: Icon, color, well, en, el }) => (
                <Button
                  key={type}
                  variant={postType === type ? 'secondary' : 'ghost'}
                  size="sm"
                  onClick={() => setPostType(type)}
                  aria-label={bilingualAria(en, el)}
                  aria-pressed={postType === type}
                  className="gap-1.5"
                >
                  <span className={cn('flex h-6 w-6 items-center justify-center rounded-md', well)}>
                    <Icon className={cn('icon-sm', color)} aria-hidden="true" />
                  </span>
                  <span className="hidden sm:inline"><BilingualText en={en} el={el} /></span>
                </Button>
              ))}
            </div>
            <div className="ml-auto flex shrink-0 gap-2">
              {/* An image and a link need somewhere to upload to, and the
                  feed has no server yet. Disabled and labelled, rather
                  than looking available and doing nothing. */}
              <WithDisabledReason reasonEn="Image attachments are not available yet" reasonEl="Η επισύναψη εικόνας δεν είναι ακόμη διαθέσιμη">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={bilingualAria('Attach an image', 'Επισύναψη εικόνας')}
                  disabled
                >
                  {/* Photos sit in the info well, like every media action. */}
                  <span className="flex h-6 w-6 items-center justify-center rounded-md bg-status-info-bg">
                    <ImageIcon className="icon-sm text-status-info" aria-hidden="true" />
                  </span>
                </Button>
              </WithDisabledReason>
              <WithDisabledReason reasonEn="Link attachments are not available yet" reasonEl="Η επισύναψη συνδέσμου δεν είναι ακόμη διαθέσιμη">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={bilingualAria('Attach a link', 'Επισύναψη συνδέσμου')}
                  disabled
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-md bg-status-neutral-bg">
                    <Link2 className="icon-sm text-status-neutral" aria-hidden="true" />
                  </span>
                </Button>
              </WithDisabledReason>
              <Button size="sm" onClick={handleSubmit} disabled={!content.trim() || busy} aria-busy={busy || undefined}>
                <Send className="icon-sm mr-1" aria-hidden="true" />
                {busy ? <BilingualText en="Posting…" el="Δημοσίευση…" /> : <BilingualText en="Post" el="Δημοσίευση" />}
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
