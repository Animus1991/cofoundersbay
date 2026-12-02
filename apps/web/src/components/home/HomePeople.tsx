'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { BilingualText } from '@/components/common/BilingualText';
import { PersonHovercard } from '@/components/common/PersonHovercard';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { useConnectionActions } from '@/hooks/useConnectionWith';
import { sendConnectionRequest, type SearchHit } from '@/lib/api';
import { bilingualAria } from '@/lib/i18n/format';
import { explainMatch, type ViewerFacts } from '@/lib/match-explain';
import { usePageList } from '@/lib/page-controls';
import { qk } from '@/lib/query-keys';
import { roleRing, roleTone } from '@/lib/role-tone';
import { cn, initialsOf } from '@/lib/utils';

/**
 * People worth meeting, a few at a time (docs §116, §173): the face, what they
 * do, the one reason they are here, and the next step with them. Everything
 * the full list can do stays on /matches. One to a row (docs §118, §173): the
 * name opens the profile; in a narrow column the action sits under the words,
 * and in a wide one at the right.
 */
export function HomePeople({ matches, viewer, myId, limit = 3 }: {
  matches: SearchHit[];
  viewer: ViewerFacts | null;
  myId: string | null | undefined;
  limit?: number;
}) {
  const { connectionOf, accept } = useConnectionActions(Boolean(myId), myId);
  const queryClient = useQueryClient();
  const { success, error: showError } = useToast();
  const [sentTo, setSentTo] = useState<ReadonlySet<string>>(() => new Set());

  const connect = useMutation({
    mutationFn: (receiverId: string) => sendConnectionRequest({ receiverId }),
    onSuccess: (_result, receiverId) => {
      setSentTo((before) => new Set(before).add(receiverId));
      success('Connection request sent successfully');
      void queryClient.invalidateQueries({ queryKey: qk('connections') });
    },
    onError: () => showError('Could not send request'),
  });

  const people = matches.filter((person) => person?.userId).slice(0, limit);
  const stateOf = (userId: string) => (sentTo.has(userId) ? 'sent' : connectionOf(userId));

  // The first page's people, as the rows say them, with where the
  // connection stands. Connecting and accepting stay the assistant's own
  // actions (send_connection with its Undo, respond_connection): a page
  // command for the same write put two cards under one request.
  const STATE_WORDS = {
    none: { en: 'not connected', el: 'χωρίς σύνδεση' },
    sent: { en: 'request sent', el: 'το αίτημα στάλθηκε' },
    received: { en: 'sent you a request', el: 'σας έστειλε αίτημα' },
    connected: { en: 'connected', el: 'σε σύνδεση' },
  } as const;
  const rowOf = (person: SearchHit, lang: 'en' | 'el') => {
    const reason = explainMatch(person, viewer, { nowMs: Date.now() })[0];
    return [person.displayName ?? '', person.headline, reason?.[lang], STATE_WORDS[stateOf(person.userId)]?.[lang]].filter(Boolean).join(' · ');
  };
  usePageList([
    {
      id: 'people_who_fit',
      labelEn: 'People who fit',
      labelEl: 'Άνθρωποι που ταιριάζουν',
      rows: people.map((person) => rowOf(person, 'en')),
      rowsEl: people.map((person) => rowOf(person, 'el')),
      total: matches.length,
    },
  ]);

  const actionOf = (person: SearchHit, state: string, name: string) => (
    state === 'received' ? (
      <Button size="sm" onClick={() => void accept(person.userId)} aria-label={bilingualAria(`Accept ${name}'s request`, `Αποδοχή αιτήματος: ${name}`)}>
        <BilingualText en="Accept" el="Αποδοχή" compact />
      </Button>
    ) : state === 'sent' ? (
      <Button size="sm" variant="ghost" disabled aria-label={bilingualAria(`Request sent to ${name}`, `Το αίτημα στάλθηκε: ${name}`)}>
        <BilingualText en="Sent" el="Στάλθηκε" compact />
      </Button>
    ) : state === 'connected' ? (
      // One filled action in the card: the answer someone waits on (Accept).
      // Connect and Message are the quiet tier, as on /matches (docs §173).
      <Button size="sm" variant="outline" asChild>
        <Link href={`/messages?to=${encodeURIComponent(person.userId)}`}>
          <BilingualText en="Message" el="Μήνυμα" compact />
        </Link>
      </Button>
    ) : (
      <Button
        size="sm"
        variant="outline"
        className="gap-1.5"
        disabled={connect.isPending}
        onClick={() => connect.mutate(person.userId)}
        aria-label={bilingualAria(`Connect with ${name}`, `Σύνδεση με ${name}`)}
      >
        <UserPlus className="icon-sm" aria-hidden="true" />
        <BilingualText en="Connect" el="Σύνδεση" compact />
      </Button>
    )
  );

  return (
    <ul className="divide-y divide-border" data-home-people="">
      {people.map((person) => {
        const reason = explainMatch(person, viewer, { nowMs: Date.now() })[0] ?? null;
        const state = stateOf(person.userId);
        const name = person.displayName ?? '';
        return (
          <li key={person.userId} className="flex items-start gap-3 py-3 [container-type:inline-size]" data-home-person={person.userId}>
            {/* The face opens the profile too; it is decorative next to the
                named link, so it leaves the tab order. */}
            <Link href={`/profiles/${person.userId}`} tabIndex={-1} aria-hidden="true" className="shrink-0 rounded-full">
              <Avatar className={cn('h-10 w-10', roleRing(person.role))}>
                <AvatarImage src={person.avatarUrl ?? undefined} alt="" />
                <AvatarFallback className={cn('text-sm font-semibold', roleTone(person.role))}>{initialsOf(name)}</AvatarFallback>
              </Avatar>
            </Link>
            <div className="flex min-w-0 flex-1 flex-col items-start gap-2 [@container(min-width:26rem)]:flex-row [@container(min-width:26rem)]:gap-3">
              <div className="min-w-0 flex-1 self-stretch">
                <p className="line-clamp-2 break-words">
                  <PersonHovercard userId={person.userId}>
                    <Link href={`/profiles/${person.userId}`} className="person-name transition-colors hover:text-primary-accessible">{name}</Link>
                  </PersonHovercard>
                </p>
                {person.headline ? <p className="truncate text-xs text-muted-foreground">{person.headline}</p> : null}
                {reason ? (
                  <p className="line-clamp-2 text-xs text-muted-foreground">
                    <BilingualText en={reason.en} el={reason.el} compact wrap />
                  </p>
                ) : null}
              </div>
              <div className="shrink-0">{actionOf(person, state, name)}</div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
