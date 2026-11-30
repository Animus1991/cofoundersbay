import { describe, expect, it } from 'vitest';
import { dedupeWaitingRows } from './home-waiting';
import type { TodayRow } from '@/components/dashboard/HomeToday';

const row = (key: string, milestoneId?: string): TodayRow => ({
  key,
  href: '/x',
  glyph: 'bell',
  en: key,
  el: key,
  milestoneId,
  ask: { en: key, el: key },
});

describe('dedupeWaitingRows', () => {
  it('keeps every row when Continue carries a board, or nothing', () => {
    const rows = [row('commitment'), row('milestone', 'm1'), row('now-messages')];
    // A board continuation passes null: no milestone leaves.
    expect(dedupeWaitingRows(rows, null)).toHaveLength(3);
    expect(dedupeWaitingRows(rows, null).map((r) => r.key)).toEqual(['commitment', 'milestone', 'now-messages']);
  });

  it('drops only the milestone row naming the continued id', () => {
    const rows = [
      row('commitment'),
      row('milestone', 'm1'),
      row('now-messages'),
    ];
    const kept = dedupeWaitingRows(rows, 'm1');
    expect(kept.map((r) => r.key)).toEqual(['commitment', 'now-messages']);
  });

  it('keeps a milestone row for another id and the aggregate row without one', () => {
    const rows = [
      row('milestone', 'm2'),
      row('milestone'), // the aggregate notice carries no id
      row('now-notifications'),
    ];
    expect(dedupeWaitingRows(rows, 'm1').map((r) => r.key)).toEqual(['milestone', 'milestone', 'now-notifications']);
  });

  it('empties the list when the continued milestone is its only row', () => {
    expect(dedupeWaitingRows([row('milestone', 'm1')], 'm1')).toEqual([]);
  });
});
