import { describe, expect, it } from 'vitest';
import type { EventItem } from './api';
import type { InvestorLead } from './fundraising-demo';
import { eventDayLabel, profileStrength, roundFigures, upcomingEvents } from './founder-overview';

const profile = (over: Record<string, unknown> = {}) => ({
  avatarUrl: null,
  headline: null,
  skills: [],
  rolePayload: null,
  ...over,
});

describe('profileStrength', () => {
  it('does not tick work experience for a bio alone; one entry does', () => {
    expect(profileStrength(profile({ bio: 'x'.repeat(80) })).checks.experience).toBe(false);
    expect(profileStrength(profile({ rolePayload: { experience: [{ title: 'CTO' }] } })).checks.experience).toBe(true);
    expect(profileStrength(profile({ rolePayload: { experience: [] } })).checks.experience).toBe(false);
    expect(profileStrength(profile({ rolePayload: { experience: 'not-a-list' } })).checks.experience).toBe(false);
  });

  it('counts the four checks as their share', () => {
    expect(profileStrength(null).pct).toBe(0);
    expect(profileStrength(undefined).pct).toBe(0);
    expect(profileStrength(profile({ avatarUrl: '/a.png', headline: 'Founder' })).pct).toBe(25);
    expect(profileStrength(profile({
      avatarUrl: '/a.png',
      headline: 'Founder',
      skills: [1, 2, 3, 4, 5],
    })).pct).toBe(50);
    expect(profileStrength(profile({
      avatarUrl: '/a.png',
      headline: 'Founder',
      skills: [1, 2, 3, 4, 5],
      rolePayload: { experience: [{}] },
    })).pct).toBe(75);
    expect(profileStrength(profile({
      avatarUrl: '/a.png',
      headline: 'Founder',
      skills: [1, 2, 3, 4, 5],
      rolePayload: { experience: [{}] },
    }), { docCount: 1, boardCount: 0 }).pct).toBe(100);
    // Four skills is not five; signals alone do not make a photo.
    expect(profileStrength(profile({ skills: [1, 2, 3, 4] })).checks.skills).toBe(false);
    expect(profileStrength(profile(), { boardCount: 2 }).checks.ideaLinked).toBe(true);
  });
});

const event = (id: string, startAt = '2030-06-01T18:00:00.000Z'): EventItem => ({
  id,
  title: `Event ${id}`,
  description: '',
  eventType: 'meetup',
  mode: 'in-person',
  startAt,
  endAt: '2030-06-01T20:00:00.000Z',
  timezone: null,
  location: null,
  isOnline: false,
  meetingUrl: null,
  capacity: null,
  coverImageUrl: null,
  attendeesCount: 0,
  host: { id: 'u1', displayName: 'Host', avatarUrl: null, role: 'organizer' },
  viewerRsvp: null,
});

describe('upcomingEvents', () => {
  it('keeps only showable entries, in order, up to the limit', () => {
    const list = [
      event('a'),
      null,
      { ...event('b'), startAt: 'not-a-date' },
      { ...event('c'), id: '' },
      undefined,
      event('d'),
      event('e'),
      event('f'),
      event('g'),
    ];
    expect(upcomingEvents(list).map((e) => e.id)).toEqual(['a', 'd', 'e']);
    expect(upcomingEvents(list, 2).map((e) => e.id)).toEqual(['a', 'd']);
    expect(upcomingEvents(undefined)).toEqual([]);
    expect(upcomingEvents(null)).toEqual([]);
    expect(upcomingEvents([])).toEqual([]);
  });
});

describe('eventDayLabel', () => {
  it('names today, tomorrow and later days; nothing for past or unknown', () => {
    expect(eventDayLabel(0)).toEqual({ en: 'Today', el: 'Σήμερα' });
    expect(eventDayLabel(1)).toEqual({ en: 'Tomorrow', el: 'Αύριο' });
    expect(eventDayLabel(5)).toEqual({ en: 'In 5d', el: 'Σε 5 ημ.' });
    expect(eventDayLabel(null)).toBeNull();
    expect(eventDayLabel(-1)).toBeNull();
  });
});

const lead = (status: InvestorLead['status']): InvestorLead => ({
  id: status,
  name: status,
  type: 'Angel',
  stage: '',
  checkSize: '',
  status,
  isVerified: false,
});

describe('roundFigures', () => {
  const round = { name: 'Seed', currency: '€', raised: 375_000, target: 750_000 };

  it('is null without a round', () => {
    expect(roundFigures(null, [])).toBeNull();
    expect(roundFigures(undefined, [])).toBeNull();
  });

  it('reads the figures and the pipeline off the leads', () => {
    const fund = roundFigures(round, [lead('committed'), lead('meeting'), lead('prospect')])!;
    expect(fund.pct).toBe(50);
    expect(fund.leads).toBe(3);
    expect(fund.committed).toBe(1);
    expect(fund.name).toBe('Seed');
    expect(fund.currency).toBe('€');
  });

  it('has no percentage without a target, and can pass 100', () => {
    expect(roundFigures({ ...round, target: 0 }, [])!.pct).toBeNull();
    expect(roundFigures({ ...round, raised: 900_000 }, [])!.pct).toBe(120);
  });
});
