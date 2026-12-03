'use client';

import { useId, useMemo, useState } from 'react';
import { BilingualText } from '@/components/common/BilingualText';
import { MentionField } from '@/components/social/MentionField';
import { Button } from '@/components/ui/button';
import { useOwnPost } from '@/hooks/useOwnPost';
import type { FeedPost } from '@/lib/api';
import { bilingualAria } from '@/lib/i18n/format';
import { toDisplay, toStored, type Mention } from '@/lib/mentions';

const LIMIT = 3000;

/**
 * Its author changes a post's words where it is read (docs §190): the same
 * soft field as the composer, the names it mentions kept, Save and Cancel.
 * Ctrl+Enter saves; Escape leaves it as it was.
 */
export function PostEditor({ post, onDone, className }: { post: FeedPost; onDone: () => void; className?: string }) {
  const own = useOwnPost();
  const start = useMemo(() => toDisplay(post.content), [post.content]);
  const [text, setText] = useState(start.text);
  const [mentions, setMentions] = useState<Mention[]>(start.mentions);
  const [busy, setBusy] = useState(false);
  const id = useId();
  const save = async () => {
    const content = toStored(text.trim(), mentions);
    if (!content || busy) return;
    if (content === post.content) { onDone(); return; }
    setBusy(true);
    const ok = await own.edit(post, { content });
    setBusy(false);
    if (ok) onDone();
  };
  return (
    <div className={className} data-post-editor="">
      <label htmlFor={id} className="sr-only">{bilingualAria('Edit your post', 'Επεξεργασία της ανάρτησής σας')}</label>
      <MentionField
        id={id}
        autoFocus
        value={text}
        maxLength={LIMIT}
        onValueChange={setText}
        mentions={mentions}
        onMentionsChange={setMentions}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void save(); }
          if (e.key === 'Escape') { e.preventDefault(); onDone(); }
        }}
        rows={4}
        className="min-h-[100px] resize-y rounded-2xl border-0 bg-muted/60 px-4 py-2.5 transition-colors hover:bg-muted/80 focus-visible:bg-muted/50"
      />
      <div className="mt-2 flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDone} disabled={busy}>
          <BilingualText en="Cancel" el="Άκυρο" compact />
        </Button>
        <Button type="button" size="sm" onClick={() => void save()} disabled={!text.trim() || busy} aria-busy={busy || undefined}>
          <BilingualText en="Save" el="Αποθήκευση" compact />
        </Button>
      </div>
    </div>
  );
}
