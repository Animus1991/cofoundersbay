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

/**
 * The row that already counts a notification of this type. A connection
 * request is also an intro request, a new message is also an unread message:
 * counted once (docs §174). The demo's notifications say `connection`, the
 * API's `connection_request`.
 */
const NOTIFICATION_ROW: Record<string, string> = {
  connection: 'now-intros',
  connection_request: 'now-intros',
  message: 'now-messages',
  commitment_update: 'commitment',
  milestone_due: 'milestone',
};

/**
 * How many things wait on the reader (docs §174, the owner's choice): every
 * row's own count — a row without one is one thing — and, of the unread
 * notifications, only those no other row on the list already counts. Until
 * the notifications are read, a notification is not taken for a duplicate.
 */
export function waitingTotal(rows: readonly TodayRow[], unreadNotifications: readonly { type: string }[] | null | undefined): number {
  const present = new Set(rows.map((row) => row.key));
  let total = 0;
  for (const row of rows) {
    const count = row.count && row.count > 0 ? row.count : 1;
    if (row.key !== 'now-notifications') {
      total += count;
      continue;
    }
    const elsewhere = (unreadNotifications ?? []).filter((note) => present.has(NOTIFICATION_ROW[note.type] ?? '')).length;
    total += Math.max(0, count - elsewhere);
  }
  return total;
}
