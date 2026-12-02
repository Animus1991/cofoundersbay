import type { AnchorHTMLAttributes } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HomeEventList } from './HomeEventList';
import { LanguagePreferenceProvider } from '@/lib/i18n/LanguagePreferenceContext';
import type { EventItem } from '@/lib/api';

const state = vi.hoisted(() => ({ events: undefined as { events: EventItem[] } | undefined, loading: false }));

vi.mock('@tanstack/react-query', () => ({ useQuery: () => ({ data: state.events, isLoading: state.loading }) }));
vi.mock('next/link', () => ({
  default: ({ href, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => <a {...props} href={href} />,
}));
vi.mock('@/components/common/BilingualText', () => ({ BilingualText: ({ en }: { en: string }) => <span>{en}</span> }));

const event = (id: string): EventItem => ({
  id,
  title: `Demo day ${id}`,
  description: '',
  eventType: 'demo_day',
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

function List() {
  return <LanguagePreferenceProvider><HomeEventList /></LanguagePreferenceProvider>;
}

beforeEach(() => {
  state.events = undefined;
  state.loading = false;
});
afterEach(cleanup);

describe('HomeEventList (docs §172)', () => {
  it('renders nothing while loading or when no events are on', () => {
    state.loading = true;
    const { container, rerender } = render(<List />);
    expect(container.firstChild).toBeNull();
    state.loading = false;
    state.events = { events: [] };
    rerender(<List />);
    expect(container.firstChild).toBeNull();
  });

  it('links each row to its event and offers all of them', () => {
    state.events = { events: [event('ev-1'), event('ev-2')] };
    render(<List />);
    const links = screen.getAllByRole('link');
    expect(links.some((a) => a.getAttribute('href') === '/events/ev-1')).toBe(true);
    expect(links.some((a) => a.getAttribute('href') === '/events/ev-2')).toBe(true);
    expect(links.some((a) => a.getAttribute('href') === '/events')).toBe(true);
  });

  it('shows only the first three of nine — the wall tells the rest', () => {
    state.events = { events: Array.from({ length: 9 }, (_, i) => event(`ev-${i + 1}`)) };
    render(<List />);
    for (let i = 1; i <= 3; i += 1) {
      expect(screen.getByRole('link', { name: new RegExp(`Demo day ev-${i} `) })).toBeTruthy();
    }
    expect(screen.queryByRole('link', { name: /Demo day ev-4 / })).toBeNull();
    expect(screen.queryByRole('link', { name: /Demo day ev-9 / })).toBeNull();
  });

  it('says once, inside the link’s name, that the reader is going', () => {
    state.events = { events: [{ ...event('ev-1'), viewerRsvp: 'going' }, event('ev-2')] };
    render(<List />);
    expect(screen.getByRole('link', { name: /Demo day ev-1 .*Going/ })).toBeTruthy();
    expect(screen.getAllByText('Going')).toHaveLength(1);
  });

  it('says the weekday and place once, and lets the row name itself', () => {
    state.events = { events: [event('ev-1')] };
    render(<List />);
    const row = screen.getByRole('link', { name: /Demo day ev-1/ });
    expect(row.textContent).toContain('Saturday · Athens');
    expect(row.hasAttribute('aria-label')).toBe(false);
  });

  it('names an online event when it has no location', () => {
    state.events = { events: [{ ...event('ev-1'), location: null, isOnline: true }] };
    render(<List />);
    expect(screen.getByRole('link', { name: /Demo day ev-1/ }).textContent).toContain('Online');
  });
});
