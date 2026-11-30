'use client';

import { useQuery } from '@tanstack/react-query';
import { HomeNextStep } from '@/components/dashboard/HomeNextStep';
import { useAskAssistant } from '@/hooks/useAskAssistant';
import { listMilestones, listResearchBoards } from '@/lib/api';
import { PREVIEW_MILESTONE_EL } from '@/lib/i18n/strings-milestones';
import { orderMilestones } from '@/lib/milestone-order';
import { qk } from '@/lib/query-keys';

/**
 * The one thing in progress (docs §116): the research board last worked on,
 * else the next open milestone. Nothing when there is neither. The kicker
 * names the state and the button the act: "Continue" over a "Continue"
 * button said the same word twice (docs §147).
 *
 * The selection lives in `useHomeContinuation` so /home can tell when its
 * waiting row is the same milestone — the card owns it then, and the row
 * leaves (docs §130.2).
 */
export function useHomeContinuation(): { kind: 'board' | 'milestone'; id: string; title: string } | null {
  const boards = useQuery({
    queryKey: qk('research-boards', false),
    queryFn: () => listResearchBoards({ archived: false }),
    staleTime: 60_000,
    retry: 0,
  });
  const milestones = useQuery({
    queryKey: qk('milestones', 'all', 'all'),
    queryFn: () => listMilestones({ limit: 100 }),
    staleTime: 60_000,
    retry: 0,
  });

  const board = [...(boards.data?.boards ?? [])]
    .filter((item) => item && !item.isArchived)
    .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))[0];
  if (board) return { kind: 'board', id: board.id, title: board.title };
  if (boards.isLoading) return null;

  const next = orderMilestones(milestones.data?.milestones ?? []).find((m) => m.status !== 'completed' && m.status !== 'cancelled');
  return next ? { kind: 'milestone', id: next.id, title: next.title } : null;
}

export function HomeContinuationCard({ target }: { target: NonNullable<ReturnType<typeof useHomeContinuation>> }) {
  const { ask } = useAskAssistant();
  if (target.kind === 'board') {
    return (
      <HomeNextStep
        kickerEn="In progress"
        kickerEl="Σε εξέλιξη"
        title={target.title}
        href={`/research/${target.id}`}
        actionEn="Continue"
        actionEl="Συνέχεια"
        askEn="Ask"
        askEl="Ρωτήστε"
        stacked
        onAsk={() => ask({
          en: `What should I do next on the board “${target.title}”?`,
          el: `Τι να κάνω στη συνέχεια στον πίνακα «${target.title}»;`,
        })}
      />
    );
  }
  const titleEl = PREVIEW_MILESTONE_EL[target.title]?.title ?? target.title;
  return (
    <HomeNextStep
      kickerEn="In progress"
      kickerEl="Σε εξέλιξη"
      titleEn={target.title}
      titleEl={titleEl}
      href="/milestones"
      actionEn="Continue"
      actionEl="Συνέχεια"
      askEn="Ask"
      askEl="Ρωτήστε"
      stacked
      onAsk={() => ask({
        en: `What is left on the milestone “${target.title}”?`,
        el: `Τι απομένει στο ορόσημο «${titleEl}»;`,
      })}
    />
  );
}

export function HomeContinue() {
  const target = useHomeContinuation();
  return target ? <HomeContinuationCard target={target} /> : null;
}
