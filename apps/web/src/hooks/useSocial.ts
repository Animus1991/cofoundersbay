'use client';

import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useToast } from '@/components/ui/toast';
import { qk } from '@/lib/query-keys';
import { getSocialSummary, reactTo, saveSubject, socialKey, subjectPath, type SocialSubject, type SocialSummary } from '@/lib/social';

type SummaryPage = { items: Record<string, SocialSummary> };

/**
 * One thing's counts, changed in every read that holds it (docs §189): the
 * wall, the updates page, a detail page. A reaction on Home is a reaction on
 * /updates the moment the reader gets there, without reading again.
 */
export function patchSocial(queryClient: QueryClient, key: string, patch: (s: SocialSummary) => SocialSummary): void {
  queryClient.setQueriesData({ queryKey: qk('social', 'summary') }, (old: unknown) => {
    const page = old as SummaryPage | undefined;
    const current = page?.items?.[key];
    if (!page || !current) return old;
    return { ...page, items: { ...page.items, [key]: patch(current) } };
  });
}

/**
 * The counts for a page of things in one read (docs §189): reactions,
 * comments, the reader's own reaction and save, and — to its author — how
 * many saw it. The key is the sorted list, so the same page reads once.
 */
export function useSocialSummary(subjects: readonly SocialSubject[], options: { enabled?: boolean } = {}) {
  const keys = useMemo(() => [...new Set(subjects.map(socialKey))].sort(), [subjects]);
  const joined = keys.join(',');
  const query = useQuery({
    queryKey: qk('social', 'summary', joined),
    queryFn: () => getSocialSummary(keys),
    enabled: keys.length > 0 && options.enabled !== false,
    staleTime: 60_000,
    retry: 0,
  });
  return { items: query.data?.items ?? {}, query };
}

/**
 * React, save and share anything the wall shows (docs §189): the count and
 * the pressed word change at once wherever the thing is shown, the server
 * follows, and a refusal puts them back and says so. Share copies the
 * thing's own page.
 */
export function useSocialActions() {
  const queryClient = useQueryClient();
  const { success, error: showError } = useToast();

  const react = useCallback(async (subject: SocialSubject): Promise<boolean> => {
    const key = socialKey(subject);
    const flip = (s: SocialSummary): SocialSummary => ({ ...s, reacted: !s.reacted, reactions: Math.max(0, s.reactions + (s.reacted ? -1 : 1)) });
    patchSocial(queryClient, key, flip);
    try {
      const result = await reactTo(subject);
      patchSocial(queryClient, key, (s) => ({ ...s, reacted: result.reacted, reactions: result.reactions }));
      return true;
    } catch (err) {
      patchSocial(queryClient, key, flip);
      showError('Could not record the reaction', err instanceof Error ? err.message : 'Please try again');
      return false;
    }
  }, [queryClient, showError]);

  const save = useCallback(async (subject: SocialSubject): Promise<boolean> => {
    const key = socialKey(subject);
    const flip = (s: SocialSummary): SocialSummary => ({ ...s, saved: !s.saved });
    let wasSaved = false;
    patchSocial(queryClient, key, (s) => { wasSaved = s.saved; return flip(s); });
    try {
      const result = await saveSubject(subject);
      patchSocial(queryClient, key, (s) => ({ ...s, saved: result.saved }));
      // The Saved page reads again when it is next opened (docs §190).
      void queryClient.invalidateQueries({ queryKey: qk('social', 'saved') });
      success(result.saved ? 'Saved for later' : 'Removed from saved');
      return true;
    } catch (err) {
      patchSocial(queryClient, key, flip);
      showError(wasSaved ? 'Could not remove it from saved' : 'Could not save it', err instanceof Error ? err.message : 'Please try again');
      return false;
    }
  }, [queryClient, success, showError]);

  const share = useCallback(async (subject: SocialSubject, extra: { groupId?: string | null } = {}): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${subjectPath(subject, extra)}`);
    } catch {
      showError('Could not copy the link', 'Your browser did not allow it.');
      return false;
    }
    success('Link copied to clipboard!');
    return true;
  }, [success, showError]);

  /** A comment added (+1) or taken away (−n): the count follows everywhere. */
  const countComments = useCallback((subject: SocialSubject, delta: number) => {
    patchSocial(queryClient, socialKey(subject), (s) => ({ ...s, comments: Math.max(0, s.comments + delta) }));
  }, [queryClient]);

  return { react, save, share, countComments };
}
