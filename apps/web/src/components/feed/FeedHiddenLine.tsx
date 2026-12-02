'use client';

import { BilingualText } from '@/components/common/BilingualText';
import { Button } from '@/components/ui/button';

/** What the reader chose for an entry, and what the line in its place says. */
export type FeedSayChoice = 'not_interested' | 'less_from_member';

export const FEED_SAY_COPY: Record<FeedSayChoice, { menu: { en: string; el: string }; done: { en: string; el: string } }> = {
  not_interested: {
    menu: { en: 'Not interested', el: 'Δεν με ενδιαφέρει' },
    done: { en: 'You won’t see this here again.', el: 'Δεν θα το ξαναδείτε εδώ.' },
  },
  less_from_member: {
    menu: { en: 'Less from this member', el: 'Λιγότερα από αυτό το μέλος' },
    done: { en: 'You’ll see less from this member.', el: 'Θα βλέπετε λιγότερα από αυτό το μέλος.' },
  },
};

/**
 * The line an entry leaves when the reader says it is not for them, or asks
 * for less from its author (docs §188): in its own place, so nothing below
 * it moves, with Undo beside it. `role="status"` says it once to a screen
 * reader. A reload simply no longer shows the entry.
 */
export function FeedHiddenLine({ choice, onUndo, busy = false }: { choice: FeedSayChoice; onUndo: () => void; busy?: boolean }) {
  const copy = FEED_SAY_COPY[choice].done;
  return (
    <div className="flex min-h-[44px] flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl bg-muted/50 px-4 py-2" role="status" data-feed-hidden={choice}>
      <p className="text-xs text-muted-foreground"><BilingualText en={copy.en} el={copy.el} compact wrap /></p>
      <Button type="button" variant="ghost" size="sm" onClick={onUndo} disabled={busy} aria-busy={busy || undefined} className="rounded-full font-medium text-foreground">
        <BilingualText en="Undo" el="Αναίρεση" compact />
      </Button>
    </div>
  );
}
