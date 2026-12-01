/**
 * Pure readings for the founder dashboard's cards: the profile-strength
 * checks, the upcoming-events pick and the round's figures. No React, so the
 * same answers serve the page and its tests.
 */
import type { EventItem } from '@/lib/api';
import { fundraisingPipelineStats, type FundRound, type InvestorLead } from '@/lib/fundraising-demo';

/** The four checks the Profile strength card lists, and their share. */
export function profileStrength(
  profile: {
    avatarUrl?: string | null;
    headline?: string | null;
    skills?: readonly unknown[] | null;
    rolePayload?: Record<string, unknown> | null;
  } | null | undefined,
  signals?: { docCount?: number | null; boardCount?: number | null } | null,
): { checks: { photoHeadline: boolean; skills: boolean; experience: boolean; ideaLinked: boolean }; pct: number } {
  const experience = profile?.rolePayload?.experience;
  const checks = {
    photoHeadline: Boolean(profile?.avatarUrl && profile?.headline),
    skills: (profile?.skills?.length ?? 0) >= 5,
    // Work experience lives in rolePayload.experience - /profile/edit stores it
    // there, not in bio (a long bio is not experience).
    experience: Array.isArray(experience) && experience.length > 0,
    ideaLinked: (signals?.docCount ?? 0) > 0 || (signals?.boardCount ?? 0) > 0,
  };
  const done = Object.values(checks).filter(Boolean).length;
  return { checks, pct: Math.round((done / 4) * 100) };
}

/** The first `limit` events that can be shown: an id, a title and a real date. */
export function upcomingEvents(events: readonly (EventItem | null | undefined)[] | null | undefined, limit = 3): EventItem[] {
  if (!events) return [];
  const out: EventItem[] = [];
  for (const event of events) {
    if (out.length >= limit) break;
    if (!event || typeof event.id !== 'string' || !event.id || typeof event.title !== 'string' || !event.title) continue;
    if (Number.isNaN(new Date(event.startAt).getTime())) continue;
    out.push(event);
  }
  return out;
}

/** "Today", "Tomorrow", "In 5d" - null once the day has passed or is unknown. */
export function eventDayLabel(daysLeft: number | null): { en: string; el: string } | null {
  if (daysLeft === null || daysLeft < 0) return null;
  if (daysLeft === 0) return { en: 'Today', el: 'Σήμερα' };
  if (daysLeft === 1) return { en: 'Tomorrow', el: 'Αύριο' };
  return { en: `In ${daysLeft}d`, el: `Σε ${daysLeft} ημ.` };
}

/** The round card's figures, from whichever round view the session resolved. */
export function roundFigures(
  round: Pick<FundRound, 'name' | 'nameEl' | 'currency' | 'raised' | 'target'> | null | undefined,
  leads: readonly InvestorLead[],
): { name: string; nameEl?: string; currency: string; raised: number; target: number; pct: number | null; leads: number; committed: number } | null {
  if (!round) return null;
  return {
    name: round.name,
    nameEl: round.nameEl,
    currency: round.currency,
    raised: round.raised,
    target: round.target,
    pct: round.target > 0 ? Math.round((round.raised / round.target) * 100) : null,
    leads: leads.length,
    committed: fundraisingPipelineStats([...leads]).committed,
  };
}
