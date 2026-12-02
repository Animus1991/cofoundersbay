import { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { homeEventSections, homeEventsQuery } from './home-events';
import { listEvents, type EventItem } from './api';
import { qk } from './query-keys';

vi.mock('./api', () => ({ listEvents: vi.fn() }));

const event = (id: string): EventItem => ({
  id,
  title: `Event ${id}`,
  description: '',
  eventType: 'meetup',
  mode: 'in-person',
  startAt: '2030-06-01T18:00:00.000Z',
  endAt: '2030-06-01T20:00:00.000Z',
  timezone: null,
  location: 'Athens',
  isOnline: false,
  meetingUrl: null,
  capacity: null,
  coverImageUrl: null,
  attendeesCount: 0,
  host: { id: 'u1', displayName: 'Host', avatarUrl: null, role: 'organizer' },
  viewerRsvp: null,
});

const listEventsMock = vi.mocked(listEvents);

describe('the one home events read', () => {
  beforeEach(() => {
    listEventsMock.mockReset();
    listEventsMock.mockResolvedValue({ events: [] });
  });

  it('serves the side list and the wall from one cache entry', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    listEventsMock.mockResolvedValue({ events: Array.from({ length: 11 }, (_, i) => event(`ev-${i + 1}`)) });
    // The consumers ask the same query object: one request, not two.
    await client.fetchQuery(homeEventsQuery);
    await client.fetchQuery(homeEventsQuery);
    expect(listEventsMock).toHaveBeenCalledTimes(1);
    expect(listEventsMock).toHaveBeenCalledWith({ scope: 'upcoming', limit: 9 });

    const data = await client.fetchQuery(homeEventsQuery);
    const sections = homeEventSections(data?.events);
    expect(sections.side.map((e) => e.id)).toEqual(['ev-1', 'ev-2', 'ev-3']);
    expect(sections.feed.map((e) => e.id)).toEqual(['ev-4', 'ev-5', 'ev-6', 'ev-7', 'ev-8', 'ev-9']);
    expect(sections.side.some((e) => sections.feed.includes(e))).toBe(false);
  });

  it('is not the /events catalog key: that read still asks for its own limit', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await client.fetchQuery(homeEventsQuery);
    await client.fetchQuery({
      queryKey: qk('events', 'upcoming', '', 'all'),
      queryFn: () => listEvents({ scope: 'upcoming', limit: 48 }),
      staleTime: 60_000,
      retry: 0,
    });
    expect(listEventsMock).toHaveBeenCalledTimes(2);
    expect(listEventsMock).toHaveBeenLastCalledWith({ scope: 'upcoming', limit: 48 });
  });

  it('gives the wall nothing when the side list already covers the events', () => {
    expect(homeEventSections(Array.from({ length: 2 }, (_, i) => event(`ev-${i + 1}`))).feed).toEqual([]);
    expect(homeEventSections(Array.from({ length: 3 }, (_, i) => event(`ev-${i + 1}`))).feed).toEqual([]);
  });
});
