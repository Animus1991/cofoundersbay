'use client';

import { useState } from 'react';
import { useSocialActions, useSocialSummary } from '@/hooks/useSocial';
import { socialKey, type SocialSubject, type SocialSummary } from '@/lib/social';
import { SocialComments } from './SocialComments';
import { SocialFoot } from './SocialFoot';

/** What Save keeps, named for its button: «Αποθήκευση: ενημέρωση». */
export const SUBJECT_NOUN: Record<SocialSubject['kind'], { en: string; el: string }> = {
  post: { en: 'post', el: 'ανάρτηση' },
  update: { en: 'update', el: 'ενημέρωση' },
  need: { en: 'need', el: 'ανάγκη' },
  event: { en: 'event', el: 'εκδήλωση' },
  program: { en: 'programme', el: 'πρόγραμμα' },
  group_post: { en: 'post', el: 'ανάρτηση' },
};

/**
 * The same foot and conversation under a founder's update, a need, an
 * event, a programme or a group post as under a post (docs §189). A list
 * hands each one its counts from one read (`summary`); `null` means that
 * read is still on its way, and nothing shows yet. Without a list — a
 * detail page — the foot reads its own.
 */
export function SubjectFoot({ subject, summary, groupId, defaultOpen = false, className, commentsClassName }: {
  subject: SocialSubject;
  summary?: SocialSummary | null;
  groupId?: string | null;
  /** A detail page opens the conversation; a card waits to be asked. */
  defaultOpen?: boolean;
  className?: string;
  commentsClassName?: string;
}) {
  const alone = useSocialSummary(summary === undefined ? [subject] : [], { enabled: summary === undefined });
  const s = summary === undefined ? alone.items[socialKey(subject)] : summary;
  const actions = useSocialActions();
  const [open, setOpen] = useState(defaultOpen);
  if (!s) return null;
  return (
    <>
      <SocialFoot
        subject={subject}
        word={s.word}
        reactions={s.reactions}
        reacted={s.reacted}
        comments={s.comments}
        views={s.views}
        saved={s.saved}
        onReact={() => void actions.react(subject)}
        onSave={() => void actions.save(subject)}
        onShare={() => void actions.share(subject, { groupId })}
        commentsOpen={open}
        onToggleComments={() => setOpen((o) => !o)}
        saveNoun={SUBJECT_NOUN[subject.kind]}
        className={className}
      />
      {open ? (
        <SocialComments
          subject={subject}
          total={s.comments}
          onCountChange={(delta) => actions.countComments(subject, delta)}
          className={commentsClassName}
        />
      ) : null}
    </>
  );
}
