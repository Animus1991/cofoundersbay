import { describe, expect, it } from 'vitest';
import { dedupeWaitingRows, waitingTotal } from './home-waiting';
import type { TodayRow } from '@/components/dashboard/HomeToday';

const counted = (key: string, count?: number): TodayRow => ({
  key,
  href: '/x',
  glyph: 'bell',
  en: key,
  el: key,
  ...(count !== undefined ? { count } : {}),
  ask: { en: key, el: key },
});

describe('how many things wait on the reader (docs §174)', () => {
  it('adds each row’s own count, and counts a row without one as one thing', () => {
    expect(waitingTotal([counted('commitment', 2), counted('now-intros', 1), counted('follow-up')], [])).toBe(4);
  });

  it('counts a notification once: not again when another row already counts it', () => {
    const rows = [counted('commitment', 2), counted('now-intros', 1), counted('now-messages', 1), counted('now-notifications', 3)];
    const unread = [{ type: 'connection' }, { type: 'message' }, { type: 'event_rsvp' }];
    // 2 + 1 + 1, and of the three notifications only the RSVP is new.
    expect(waitingTotal(rows, unread)).toBe(5);
  });

  it('keeps a notification whose row is not on the list', () => {
    const rows = [counted('commitment', 2), counted('now-notifications', 2)];
    expect(waitingTotal(rows, [{ type: 'connection_request' }, { type: 'message' }])).toBe(4);
  });

  it('takes no notification for a duplicate before the notifications are read', () => {
    expect(waitingTotal([counted('now-intros', 1), counted('now-notifications', 2)], undefined)).toBe(3);
  });

  it('never counts below zero', () => {
    expect(waitingTotal([counted('now-intros', 1), counted('now-notifications', 1)], [{ type: 'connection' }, { type: 'connection' }])).toBe(1);
  });
});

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
