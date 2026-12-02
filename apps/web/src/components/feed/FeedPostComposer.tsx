'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Award, Image as ImageIcon, Link2, Loader2, MessageCircle, Send, Sparkles, Target, TrendingUp, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { BilingualText } from '@/components/common/BilingualText';
import { FormDraftNotice } from '@/components/common/FormDraftNotice';
import { FEED_MEDIA, uploadFeedMedia } from '@/lib/api';
import { bilingualAria } from '@/lib/i18n/format';
import { cn, initialsOf } from '@/lib/utils';
import { roleTone } from '@/lib/role-tone';
import { useBilingualString } from '@/lib/i18n/LanguagePreferenceContext';
import { useStoredUser } from '@/hooks/useStoredUser';
import { useFormDraft } from '@/lib/form-draft';

export type FeedPostType = 'update' | 'milestone' | 'question' | 'announcement' | 'achievement';

/** What a post carries besides its words (docs §188). */
export type FeedPostAttachments = { link?: string; mediaUrls?: string[] };

// Each type's icon sits in its own quiet tinted well (docs §137): news
// info, a milestone success, a question warning, word-of-mouth accent.
const TYPES: { type: FeedPostType; icon: typeof Sparkles; color: string; well: string; en: string; el: string }[] = [
  { type: 'update', icon: Sparkles, color: 'text-status-info', well: 'bg-status-info-bg', en: 'Update', el: 'Ενημέρωση' },
  { type: 'milestone', icon: Target, color: 'text-status-success', well: 'bg-status-success-bg', en: 'Milestone', el: 'Ορόσημο' },
  { type: 'question', icon: MessageCircle, color: 'text-status-warning', well: 'bg-status-warning-bg', en: 'Question', el: 'Ερώτηση' },
  { type: 'announcement', icon: TrendingUp, color: 'text-status-accent', well: 'bg-status-accent-bg', en: 'Announcement', el: 'Ανακοίνωση' },
  { type: 'achievement', icon: Award, color: 'text-status-accent', well: 'bg-status-accent-bg', en: 'Achievement', el: 'Επίτευγμα' },
];

type Picture = { key: string; name: string; preview: string; url?: string; failed?: { en: string; el: string } };

/** A web address as typed: `harbor.example/deck` reads as https. Null when it is not one. */
export function readLink(text: string): string | null {
  const raw = text.trim();
  if (!raw) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(withScheme);
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || !url.hostname.includes('.')) return null;
    return url.toString();
  } catch {
    return null;
  }
}

type Props = {
  /**
   * Page callback. May be sync or async; a throw or rejection keeps the
   * draft. The third argument is there only when the post carries a link or
   * pictures.
   */
  onPost: (content: string, type: FeedPostType, attachments?: FeedPostAttachments) => void | Promise<void>;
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
  // A link and up to four pictures (docs §188): the two buttons that said
  // "not available yet" now attach.
  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState('');
  const [linkWrong, setLinkWrong] = useState(false);
  const [pictures, setPictures] = useState<Picture[]>([]);
  const [pictureNote, setPictureNote] = useState<{ en: string; el: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // Each picture's key: a count, not a random number (fabricatedDataGuard).
  const nextPicture = useRef(0);
  const linkRef = useRef<HTMLInputElement>(null);
  const baseId = useId();
  const errorId = `${baseId}-error`;
  const linkId = `${baseId}-link`;
  const linkErrorId = `${baseId}-link-error`;
  const uploading = pictures.some((p) => !p.url && !p.failed);

  // The assistant's draft_post fills the words and the kind; nothing is
  // posted until the member presses Post (docs §173).
  const draft = useFormDraft('post', (fields) => {
    if (typeof fields.content === 'string') setContent(fields.content);
    if (typeof fields.type === 'string' && TYPES.some((t) => t.type === fields.type)) setPostType(fields.type as FeedPostType);
    setIsExpanded(true);
    setFailed(false);
  });

  // A preview is the browser's own copy of the file: let it go with the picture.
  const previews = useRef<string[]>([]);
  useEffect(() => () => { previews.current.forEach((url) => { try { URL.revokeObjectURL(url); } catch { /* not an object URL */ } }); }, []);

  const addPictures = (files: FileList | null) => {
    if (!files?.length) return;
    setPictureNote(null);
    const room = FEED_MEDIA.max - pictures.length;
    const chosen = [...files];
    if (chosen.length > room) {
      setPictureNote({ en: `A post carries at most ${FEED_MEDIA.max} pictures.`, el: `Μια ανάρτηση έχει έως ${FEED_MEDIA.max} εικόνες.` });
    }
    for (const file of chosen.slice(0, Math.max(0, room))) {
      nextPicture.current += 1;
      const key = `picture-${nextPicture.current}`;
      let preview = '';
      try {
        preview = URL.createObjectURL(file);
        previews.current.push(preview);
      } catch {
        /* no preview: the upload's own address shows once it is back */
      }
      const wrong = !file.type.startsWith('image/')
        ? { en: 'Not a picture', el: 'Δεν είναι εικόνα' }
        : file.size > FEED_MEDIA.bytes
          ? { en: 'Larger than 8 MB', el: 'Μεγαλύτερη από 8 MB' }
          : undefined;
      setPictures((before) => [...before, { key, name: file.name, preview, failed: wrong }]);
      if (wrong) continue;
      uploadFeedMedia(file)
        .then(({ upload }) => setPictures((before) => before.map((p) => (p.key === key ? { ...p, url: upload.url } : p))))
        .catch(() => setPictures((before) => before.map((p) => (p.key === key ? { ...p, failed: { en: 'Upload failed', el: 'Η μεταφόρτωση απέτυχε' } } : p))));
    }
  };

  const removePicture = (key: string) => {
    setPictures((before) => before.filter((p) => p.key !== key));
    setPictureNote(null);
  };

  const handleSubmit = async () => {
    if (!content.trim() || busy || uploading) return;
    const linkUrl = linkOpen ? readLink(link) : null;
    if (linkOpen && link.trim() && !linkUrl) {
      setLinkWrong(true);
      linkRef.current?.focus();
      return;
    }
    const mediaUrls = pictures.filter((p) => p.url && !p.failed).map((p) => p.url as string);
    const attachments: FeedPostAttachments = {
      ...(linkUrl ? { link: linkUrl } : {}),
      ...(mediaUrls.length ? { mediaUrls } : {}),
    };
    setBusy(true);
    setFailed(false);
    try {
      if (attachments.link || attachments.mediaUrls) await onPost(content, postType, attachments);
      else await onPost(content, postType);
      setContent('');
      setIsExpanded(false);
      setLink('');
      setLinkOpen(false);
      setPictures([]);
      setPictureNote(null);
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
          <div className="min-w-0 flex-1 space-y-2">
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
            {/* The link, in the composer's own soft fill (docs §188). */}
            {linkOpen ? (
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <label htmlFor={linkId} className="sr-only">{bilingualAria('Link', 'Σύνδεσμος')}</label>
                  <Input
                    ref={linkRef}
                    id={linkId}
                    type="url"
                    inputMode="url"
                    value={link}
                    onChange={(e) => { setLink(e.target.value); if (linkWrong) setLinkWrong(false); }}
                    placeholder="https://…"
                    aria-invalid={linkWrong || undefined}
                    aria-describedby={linkWrong ? linkErrorId : undefined}
                    className="h-[36px] rounded-full border-0 bg-muted/60 px-4 transition-colors hover:bg-muted/80 focus-visible:bg-muted/50"
                    data-composer-link=""
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 shrink-0 rounded-full"
                    aria-label={bilingualAria('Remove the link', 'Αφαίρεση του συνδέσμου')}
                    onClick={() => { setLink(''); setLinkOpen(false); setLinkWrong(false); }}
                    data-keep-icon=""
                  >
                    <X className="icon-sm" aria-hidden="true" />
                  </Button>
                </div>
                {linkWrong ? (
                  <p id={linkErrorId} role="alert" className="ps-4 text-xs text-destructive-accessible">
                    <BilingualText en="That is not a web address. A link starts with http:// or https://." el="Δεν είναι διεύθυνση ιστού. Ένας σύνδεσμος ξεκινά με http:// ή https://." compact wrap />
                  </p>
                ) : null}
              </div>
            ) : null}
            {/* The pictures, as they will read: small, in a row, each with
                its own Remove; one still uploading says so (docs §188). */}
            {pictures.length > 0 ? (
              <ul className="flex flex-wrap gap-2" aria-label={bilingualAria('Pictures in the post', 'Εικόνες της ανάρτησης')} data-composer-pictures="">
                {pictures.map((picture, i) => (
                  <li key={picture.key} className="relative h-16 w-16 overflow-hidden rounded-xl bg-muted">
                    {picture.preview || picture.url ? (
                      <img src={picture.url ?? picture.preview} alt={sayOne(`Picture ${i + 1}: ${picture.name}`, `Εικόνα ${i + 1}: ${picture.name}`)} className={cn('h-full w-full object-cover', (!picture.url || picture.failed) && 'opacity-60')} />
                    ) : null}
                    {!picture.url && !picture.failed ? (
                      <span className="absolute inset-0 flex items-center justify-center" role="status" aria-label={bilingualAria('Uploading', 'Μεταφόρτωση')} data-keep-icon="">
                        <Loader2 className="icon-sm animate-spin text-foreground" aria-hidden="true" />
                      </span>
                    ) : null}
                    {picture.failed ? (
                      <span className="absolute inset-x-0 bottom-0 bg-background/85 px-1 py-0.5 text-center text-[10px] leading-tight text-destructive-accessible">
                        <BilingualText en={picture.failed.en} el={picture.failed.el} compact />
                      </span>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => removePicture(picture.key)}
                      className="absolute end-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-background/85 text-foreground shadow-sm transition-colors hover:bg-background"
                      aria-label={bilingualAria(`Remove picture ${i + 1}`, `Αφαίρεση εικόνας ${i + 1}`)}
                      data-keep-icon=""
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            {pictureNote ? (
              <p className="text-xs text-muted-foreground" role="status"><BilingualText en={pictureNote.en} el={pictureNote.el} compact wrap /></p>
            ) : null}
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
                  {/* The well is the type's mark (docs §137): kept, or the
                      global rule for labelled buttons empties it and a phone,
                      where the word is hidden, shows five blank pills. */}
                  <span className={cn('flex h-6 w-6 items-center justify-center rounded-md', well)} data-keep-icon="">
                    <Icon className={cn('icon-sm', color)} aria-hidden="true" />
                  </span>
                  <span className="hidden sm:inline"><BilingualText en={en} el={el} /></span>
                </Button>
              ))}
            </div>
            <div className="ml-auto flex shrink-0 gap-2">
              <input
                ref={fileRef}
                type="file"
                accept={FEED_MEDIA.accept}
                multiple
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(e) => { addPictures(e.target.files); e.target.value = ''; }}
                data-composer-file=""
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={bilingualAria('Attach an image', 'Επισύναψη εικόνας')}
                title={pictures.length >= FEED_MEDIA.max ? bilingualAria(`At most ${FEED_MEDIA.max} pictures`, `Έως ${FEED_MEDIA.max} εικόνες`) : undefined}
                disabled={pictures.length >= FEED_MEDIA.max}
                onClick={() => fileRef.current?.click()}
              >
                {/* Photos sit in the info well, like every media action. */}
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-status-info-bg" data-keep-icon="">
                  <ImageIcon className="icon-sm text-status-info" aria-hidden="true" />
                </span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={bilingualAria('Attach a link', 'Επισύναψη συνδέσμου')}
                aria-expanded={linkOpen}
                onClick={() => {
                  setLinkOpen(true);
                  window.setTimeout(() => linkRef.current?.focus(), 0);
                }}
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-status-neutral-bg" data-keep-icon="">
                  <Link2 className="icon-sm text-status-neutral" aria-hidden="true" />
                </span>
              </Button>
              <Button size="sm" onClick={handleSubmit} disabled={!content.trim() || busy || uploading} aria-busy={busy || uploading || undefined}>
                <Send className="icon-sm mr-1" aria-hidden="true" />
                {busy ? <BilingualText en="Posting…" el="Δημοσίευση…" /> : uploading ? <BilingualText en="Uploading…" el="Μεταφόρτωση…" /> : <BilingualText en="Post" el="Δημοσίευση" />}
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
