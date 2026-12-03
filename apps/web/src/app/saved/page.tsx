'use client';

import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { SavedItemKind } from '@cofounderbay/shared';
import { BilingualText } from '@/components/common/BilingualText';
import { CardHead } from '@/components/common/CardAnatomy';
import { RelativeTime } from '@/components/common/RelativeTime';
import { AppShell } from '@/components/layout/AppShell';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { patchSocial } from '@/hooks/useSocial';
import { patchFeedPost } from '@/lib/feed-cache';
import { bilingualAria } from '@/lib/i18n/format';
import { rowOptions, usePageControls, usePageList, type PageControlRunResult } from '@/lib/page-controls';
import { qk } from '@/lib/query-keys';
import { listSavedItems, unsaveItem } from '@/lib/saved-items-api';
import { listSaved, saveSubject, socialKey, subjectPath, type SavedThing, type SocialKind } from '@/lib/social';
import { formatRelativeTime, initialsOf } from '@/lib/utils';

type Row = {
  key: string;
  kind: SocialKind | SavedItemKind;
  id: string;
  title: string;
  href: string;
  from?: SavedThing['from'];
  savedAt: string;
};

/** The kind of each saved thing, said once on its row. */
const KIND_WORDS: Record<Row['kind'], { en: string; el: string }> = {
  post: { en: 'Post', el: 'Ανάρτηση' },
  update: { en: 'Founder update', el: 'Ενημέρωση ιδρυτή' },
  need: { en: 'Need', el: 'Ανάγκη' },
  event: { en: 'Event', el: 'Εκδήλωση' },
  program: { en: 'Programme', el: 'Πρόγραμμα' },
  group_post: { en: 'Group post', el: 'Ανάρτηση ομάδας' },
  opportunity: { en: 'Opportunity', el: 'Ευκαιρία' },
  job: { en: 'Job', el: 'Θέση' },
};

const SOCIAL = new Set<string>(['post', 'update', 'need', 'event', 'program', 'group_post']);

/**
 * Everything the reader kept for later, in one place (docs §190): posts,
 * founder updates, needs, events, programmes and group posts saved from
 * their foot, and the opportunities and jobs saved from their pages —
 * newest first, each a way back to where it is read and a quiet Remove.
 * Until this page a save went nowhere the reader could find it again.
 */
export default function SavedPage() {
  const queryClient = useQueryClient();
  const { success, error: showError } = useToast();
  const social = useQuery({ queryKey: qk('social', 'saved'), queryFn: listSaved, retry: 0 });
  const listings = useQuery({ queryKey: qk('saved-items', 'all'), queryFn: () => listSavedItems(), retry: 0 });

  const rows: Row[] = [
    ...(social.data?.items ?? []).map((s) => ({
      key: `${s.kind}:${s.id}`,
      kind: s.kind,
      id: s.id,
      title: s.title,
      href: s.link || subjectPath({ kind: s.kind, id: s.id }),
      from: s.from,
      savedAt: s.savedAt,
    })),
    ...(listings.data ?? []).map((l) => ({
      key: `${l.kind}:${l.itemId}`,
      kind: l.kind,
      id: l.itemId,
      title: l.title,
      href: l.kind === 'job' ? '/jobs' : '/opportunities',
      savedAt: l.savedAt,
    })),
  ].sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  const loading = social.isLoading || listings.isLoading;
  const failed = social.isError && listings.isError;

  const remove = async (row: Row): Promise<PageControlRunResult> => {
    try {
      if (SOCIAL.has(row.kind)) {
        const subject = { kind: row.kind as SocialKind, id: row.id };
        await saveSubject(subject);
        queryClient.setQueryData<{ items: SavedThing[] }>(qk('social', 'saved'), (old) => (old ? { items: old.items.filter((i) => `${i.kind}:${i.id}` !== row.key) } : old));
        patchSocial(queryClient, socialKey(subject), (s) => ({ ...s, saved: false }));
        if (row.kind === 'post') patchFeedPost(queryClient, row.id, (p) => ({ ...p, isBookmarked: false }));
      } else {
        await unsaveItem(row.kind as SavedItemKind, row.id);
        await queryClient.invalidateQueries({ queryKey: qk('saved-items') });
      }
      success('Removed from saved');
      return undefined;
    } catch (err) {
      showError('Could not remove it from saved', err instanceof Error ? err.message : 'Please try again');
      return { error: 'The change could not be saved.' };
    }
  };

  usePageList([{
    id: 'saved',
    labelEn: 'Saved',
    labelEl: 'Αποθηκευμένα',
    rows: loading ? undefined : rows.map((r) => [KIND_WORDS[r.kind].en, r.title, r.from?.name].filter(Boolean).join(' · ')),
    rowsEl: loading ? undefined : rows.map((r) => [KIND_WORDS[r.kind].el, r.title, r.from?.name].filter(Boolean).join(' · ')),
    total: loading ? undefined : rows.length,
  }]);
  usePageControls([
    {
      id: 'unsave_item',
      labelEn: 'Remove something from saved',
      labelEl: 'Αφαίρεση από τα αποθηκευμένα',
      writes: true,
      options: rowOptions(rows, (r) => r.key, (r) => `${KIND_WORDS[r.kind].en}: ${r.title}`, (r) => `${KIND_WORDS[r.kind].el}: ${r.title}`),
      ...(rows.length ? {} : { unavailableEn: 'Nothing is saved.', unavailableEl: 'Δεν υπάρχει τίποτα αποθηκευμένο.' }),
      run: (v) => { const row = rows.find((r) => r.key === v); return row ? remove(row) : Promise.resolve({ error: 'That is no longer saved.' }); },
    },
  ]);

  return (
    <AppShell
      title="Saved"
      titleEl="Αποθηκευμένα"
      description="What you kept for later: posts, updates, needs, events, programmes, opportunities and jobs."
      descriptionEl="Ό,τι κρατήσατε για αργότερα: αναρτήσεις, ενημερώσεις, ανάγκες, εκδηλώσεις, προγράμματα, ευκαιρίες και θέσεις."
      readingWidth
    >
      <div className="space-y-6" data-saved-page="">
        {loading ? (
          <div className="space-y-3" aria-hidden="true">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 rounded-2xl" />)}
          </div>
        ) : failed ? (
          <Card>
            <CardContent className="space-y-3">
              <p className="card-body text-muted-foreground"><BilingualText en="What you saved could not be read just now." el="Τα αποθηκευμένα δεν διαβάστηκαν αυτή τη στιγμή." wrap /></p>
              <Button size="sm" variant="secondary" onClick={() => { void social.refetch(); void listings.refetch(); }}>
                <BilingualText en="Try again" el="Δοκιμάστε ξανά" compact />
              </Button>
            </CardContent>
          </Card>
        ) : rows.length === 0 ? (
          <Card>
            <CardContent className="space-y-3">
              <p className="card-title"><BilingualText en="Nothing saved yet" el="Τίποτα αποθηκευμένο ακόμη" compact /></p>
              <p className="card-body text-muted-foreground">
                <BilingualText
                  en="«Save» under a post, an update, a need or an event keeps it here, as does Save on an opportunity or a job."
                  el="Η «Αποθήκευση» κάτω από μια ανάρτηση, μια ενημέρωση, μια ανάγκη ή μια εκδήλωση την κρατά εδώ, όπως και σε μια ευκαιρία ή μια θέση."
                  wrap
                />
              </p>
              <Button size="sm" variant="secondary" asChild>
                <Link href="/feed"><BilingualText en="Go to the feed" el="Στη Ροή" compact /></Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent>
              <ul className="divide-y divide-border" aria-label={bilingualAria('Saved', 'Αποθηκευμένα')}>
                {rows.map((r) => (
                  <li key={r.key} className="py-3 first:pt-0 last:pb-0" data-saved-row={r.kind}>
                    <CardHead
                      mark={(
                        <Avatar className={r.from?.square ? 'h-10 w-10 rounded-xl' : 'h-10 w-10'}>
                          {r.from?.avatarUrl ? <AvatarImage src={r.from.avatarUrl} alt="" className={r.from.square ? 'rounded-xl' : undefined} /> : null}
                          <AvatarFallback className={r.from?.square ? 'rounded-xl bg-primary/10 font-semibold text-primary-accessible' : 'bg-primary/10 font-semibold text-primary-accessible'}>
                            {initialsOf(r.from?.name || r.title)}
                          </AvatarFallback>
                        </Avatar>
                      )}
                      title={<Link href={r.href} className="line-clamp-2 transition-colors hover:text-primary-accessible">{r.title}</Link>}
                      meta={(
                        <>
                          <BilingualText en={KIND_WORDS[r.kind].en} el={KIND_WORDS[r.kind].el} compact />
                          {r.from?.name ? <> · <span>{r.from.name}</span></> : null}
                          {' · '}
                          <span className="whitespace-nowrap"><RelativeTime date={r.savedAt} format={formatRelativeTime} /></span>
                        </>
                      )}
                      asideStays
                      aside={(
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-muted-foreground"
                          aria-label={bilingualAria(`Remove “${r.title}” from saved`, `Αφαίρεση από τα αποθηκευμένα: «${r.title}»`)}
                          onClick={() => void remove(r)}
                        >
                          <BilingualText en="Remove" el="Αφαίρεση" compact />
                        </Button>
                      )}
                    />
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}
      </div>
    </AppShell>
  );
}
