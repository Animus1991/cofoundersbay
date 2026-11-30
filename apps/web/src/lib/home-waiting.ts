import type { TodayRow } from '@/components/dashboard/HomeToday';

/**
 * The waiting list and HomeContinue can name the same milestone: Continue
 * owns it then, and the row leaves (docs §130.2). Only the single-overdue
 * notice carries an id, and only that exact milestone leaves — an
 * aggregate notice and every other row stay.
 */
export function dedupeWaitingRows(rows: TodayRow[], continuedMilestoneId: string | null): TodayRow[] {
  if (!continuedMilestoneId) return rows;
  return rows.filter((row) => row.key !== 'milestone' || row.milestoneId !== continuedMilestoneId);
}
