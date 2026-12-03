'use client';

import { useState, type ReactNode } from 'react';
import { Bookmark, Heart, MessageCircle, PartyPopper, Share2 } from 'lucide-react';
import { BilingualText } from '@/components/common/BilingualText';
import { CardFoot } from '@/components/common/CardAnatomy';
import { FactLine } from '@/components/common/FactLine';
import { Button } from '@/components/ui/button';
import { bilingualAria } from '@/lib/i18n/format';
import { REACTION_COPY, commentCount, reactionCount, shareCount, viewCount, type ReactionWord, type SocialSubject } from '@/lib/social';
import { cn } from '@/lib/utils';
import { ReactorsDialog } from './ReactorsDialog';

/**
 * The foot of everything the wall shows (docs §138, §188, §189): a post, a
 * founder's update, a need, an event, a programme, a group post. First who
 * answered — «47 μου αρέσει · 12 σχόλια», only the counts that are there,
 * and to its author alone «120 το είδαν» — then the four verbs on the
 * text's own edge, each with its quiet tint on hover (§137).
 *
 * The reaction says the kind's one word: «Συγχαρητήρια» on a milestone,
 * «Μου αρέσει» elsewhere (§189). Its count opens who reacted; the comment
 * count opens the conversation, as the Comment verb does.
 *
 * The verbs rest in the captions' quiet ink and take their tint on hover,
 * focus or when on (§190): repeated under every card at full ink they
 * outweighed the titles, and a card's one emphasised control is its own
 * action — «Θα έρθω», «Αίτηση» — not the four that every card shares.
 */
export function SocialFoot({
  subject,
  word,
  reactions,
  reacted,
  comments,
  shares = 0,
  views = null,
  saved,
  onReact,
  onSave,
  onShare,
  commentsOpen,
  onToggleComments,
  saveNoun,
  className,
}: {
  subject: SocialSubject;
  word: ReactionWord;
  reactions: number;
  reacted: boolean;
  comments: number;
  shares?: number;
  /** Its author only; null for everyone else. */
  views?: number | null;
  saved: boolean;
  onReact: () => void;
  onSave: () => void;
  onShare: () => void;
  commentsOpen: boolean;
  onToggleComments: () => void;
  /** What Save keeps, for its name: «ανάρτηση», «ενημέρωση». */
  saveNoun?: { en: string; el: string };
  className?: string;
}) {
  const [whoOpen, setWhoOpen] = useState(false);
  const copy = REACTION_COPY[word];
  const Mark = word === 'congrats' ? PartyPopper : Heart;
  const counts: Array<{ key: string; node: ReactNode }> = [];
  if (reactions > 0) {
    const c = reactionCount(word, reactions);
    counts.push({
      key: 'reactions',
      node: (
        <button type="button" className="underline-offset-4 transition-colors hover:text-foreground hover:underline" onClick={() => setWhoOpen(true)} data-social-reactors="">
          <BilingualText en={c.en} el={c.el} compact />
        </button>
      ),
    });
  }
  if (comments > 0) {
    const c = commentCount(comments);
    counts.push({
      key: 'comments',
      node: (
        <button type="button" className="underline-offset-4 transition-colors hover:text-foreground hover:underline" onClick={onToggleComments} aria-expanded={commentsOpen}>
          <BilingualText en={c.en} el={c.el} compact />
        </button>
      ),
    });
  }
  if (shares > 0) {
    const c = shareCount(shares);
    counts.push({ key: 'shares', node: <BilingualText en={c.en} el={c.el} compact /> });
  }
  if (views !== null && views > 0) {
    const c = viewCount(views);
    counts.push({ key: 'views', node: <span data-social-views=""><BilingualText en={c.en} el={c.el} compact /></span> });
  }
  const noun = saveNoun ?? { en: 'this', el: 'αυτό' };
  return (
    <>
      <CardFoot
        className={cn('flex-col !items-start gap-y-1', className)}
        meta={counts.length ? (
          <span data-post-counts="" data-social-counts="">
            <FactLine items={counts.map((c) => <span key={c.key}>{c.node}</span>)} />
          </span>
        ) : undefined}
      >
        {/* The first word starts where the text does: the buttons' own
            padding stands outside that edge. */}
        <div className="-ms-3 flex flex-wrap items-center gap-1" data-post-verbs="" data-social-verbs="">
          <Button
            variant="ghost"
            size="sm"
            onClick={onReact}
            aria-pressed={reacted}
            className={cn('rounded-full text-muted-foreground hover:bg-status-accent-bg hover:text-status-accent', reacted && 'text-status-accent')}
            data-social-react={word}
          >
            <Mark className={cn('icon-sm mr-1', reacted && 'fill-current')} aria-hidden="true" />
            <BilingualText en={copy.en} el={copy.el} compact />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={commentsOpen}
            onClick={onToggleComments}
            className={cn('rounded-full text-muted-foreground hover:bg-status-info-bg hover:text-status-info', commentsOpen && 'text-status-info')}
          >
            <MessageCircle className="icon-sm mr-1" aria-hidden="true" />
            <BilingualText en="Comment" el="Σχόλιο" compact />
          </Button>
          <Button variant="ghost" size="sm" onClick={onShare} className="rounded-full text-muted-foreground hover:bg-status-neutral-bg hover:text-status-neutral">
            <Share2 className="icon-sm mr-1" aria-hidden="true" />
            <BilingualText en="Share" el="Κοινοποίηση" compact />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={onSave}
            className={cn('rounded-full text-muted-foreground hover:bg-status-warning-bg hover:text-status-warning', saved && 'text-status-warning')}
            // The name carries the word on the button ("Save"), so a voice
            // user saying "Save" reaches it.
            aria-label={saved
              ? bilingualAria('Saved — remove from saved', 'Αποθηκευμένο — αφαίρεση από τα αποθηκευμένα')
              : bilingualAria(`Save ${noun.en}`, `Αποθήκευση: ${noun.el}`)}
            aria-pressed={saved}
          >
            {/* Words on a wide card, like the three beside it; on a phone the
                mark alone, so the four fit one row. */}
            <Bookmark className={cn('icon-sm sm:hidden', saved && 'fill-current')} aria-hidden="true" />
            <span className="hidden sm:inline"><BilingualText en="Save" el="Αποθήκευση" compact /></span>
          </Button>
        </div>
      </CardFoot>
      {reactions > 0 ? <ReactorsDialog subject={subject} word={word} open={whoOpen} onOpenChange={setWhoOpen} /> : null}
    </>
  );
}
