'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Heart, PartyPopper } from 'lucide-react';
import { BilingualText } from '@/components/common/BilingualText';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { qk } from '@/lib/query-keys';
import { roleTone } from '@/lib/role-tone';
import { listReactors, reactionCount, socialKey, type ReactionWord, type SocialSubject } from '@/lib/social';
import { cn, initialsOf } from '@/lib/utils';

/**
 * Who answered with the kind's word (docs §189): the count under a post
 * opens it — «47 μου αρέσει» becomes 47 faces with their names and
 * headlines, newest first, each a way to their profile.
 */
export function ReactorsDialog({ subject, word, open, onOpenChange }: {
  subject: SocialSubject;
  word: ReactionWord;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const who = useQuery({
    queryKey: qk('social', 'reactors', socialKey(subject)),
    queryFn: () => listReactors(subject),
    enabled: open,
    staleTime: 30_000,
    retry: 0,
  });
  const count = reactionCount(word, who.data?.total ?? 0);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader icon={word === 'congrats' ? PartyPopper : Heart} tone="accent">
          <DialogTitle>
            {who.data ? <BilingualText en={count.en} el={count.el} compact /> : <BilingualText en="Reactions" el="Αντιδράσεις" compact />}
          </DialogTitle>
          <DialogDescription className="sr-only">
            <BilingualText en="The members who reacted, newest first." el="Τα μέλη που αντέδρασαν, τα πιο πρόσφατα πρώτα." compact />
          </DialogDescription>
        </DialogHeader>
        {who.isLoading ? (
          <div className="space-y-2" aria-hidden="true">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 rounded-xl" />)}
          </div>
        ) : who.isError ? (
          <p className="text-sm text-muted-foreground" role="status">
            <BilingualText en="The list could not be read just now." el="Η λίστα δεν διαβάστηκε αυτή τη στιγμή." compact wrap />{' '}
            <button type="button" className="font-medium text-foreground underline-offset-4 hover:underline" onClick={() => void who.refetch()}>
              <BilingualText en="Try again" el="Δοκιμάστε ξανά" compact />
            </button>
          </p>
        ) : (
          <ul className="-mx-2 max-h-[60vh] divide-y divide-border overflow-y-auto" data-reactors="">
            {(who.data?.people ?? []).map((p) => (
              <li key={p.id}>
                <Link href={`/profiles/${encodeURIComponent(p.id)}`} className="flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-muted/60" onClick={() => onOpenChange(false)}>
                  <Avatar className="h-10 w-10 shrink-0">
                    {p.avatarUrl ? <AvatarImage src={p.avatarUrl} alt="" /> : null}
                    <AvatarFallback className={cn('font-semibold', roleTone(p.role ?? undefined))}>{initialsOf(p.displayName)}</AvatarFallback>
                  </Avatar>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-foreground">{p.displayName}</span>
                    {p.headline ? <span className="block truncate text-xs text-muted-foreground">{p.headline}</span> : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {who.data && who.data.total > who.data.people.length ? (
          <p className="text-xs text-muted-foreground">
            <BilingualText
              en={`The ${who.data.people.length} most recent of ${who.data.total}.`}
              el={`Τα ${who.data.people.length} πιο πρόσφατα από ${who.data.total}.`}
              compact
            />
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
