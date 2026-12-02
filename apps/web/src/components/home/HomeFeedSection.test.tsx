import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EventItem, FeedPost, ProgramItem } from '@/lib/api';
import type { CommitmentCard } from '@/lib/commitments-api';
import type { FounderUpdate } from '@/lib/updates-api';
import { LanguagePreferenceProvider } from '@/lib/i18n/LanguagePreferenceContext';
import { HomeFeedSection } from './HomeFeedSection';

const mocks = vi.hoisted(() => ({
  getMeProfile: vi.fn(),
  getPersonalizedFeed: vi.fn(),
  listEvents: vi.fn(),
  listPrograms: vi.fn(),
  searchProfiles: vi.fn(),
  listCommitmentCards: vi.fn(),
  getFollowing: vi.fn(),
  getUpdatesFeed: vi.fn(),
}));

vi.mock('next/link', async () => {
  const { forwardRef } = await import('react');
  return {
    default: forwardRef<HTMLAnchorElement, AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }>(
      function Link({ href, children, ...props }, ref) {
        return <a ref={ref} href={href} {...props}>{children}</a>;
      },
    ),
  };
});
vi.mock('@/lib/api', () => ({
  getMeProfile: mocks.getMeProfile,
  getPersonalizedFeed: mocks.getPersonalizedFeed,
  listEvents: mocks.listEvents,
  listPrograms: mocks.listPrograms,
  searchProfiles: mocks.searchProfiles,
}));
vi.mock('@/lib/commitments-api', () => ({ listCommitmentCards: mocks.listCommitmentCards }));
vi.mock('@/lib/updates-api', () => ({
  getFollowing: mocks.getFollowing,
  getUpdatesFeed: mocks.getUpdatesFeed,
}));
vi.mock('@/hooks/useStoredUser', () => ({
  useStoredUser: () => ({ id: 'me', displayName: 'Alex Reader', avatarUrl: null }),
}));
vi.mock('@/hooks/useAskAssistant', () => ({
  useAskAssistant: () => ({ ask: vi.fn(), hrefFor: () => '/ai', inPlace: true }),
}));
vi.mock('@/lib/page-controls', () => ({
  choiceControl: (id: string) => ({ id, labelEn: id, labelEl: id, writes: false, run: vi.fn() }),
  usePageControls: () => {},
  usePageList: () => {},
}));

const event = (n: number): EventItem => ({
  id: `event-${n}`,
  title: `Event ${n}`,
  description: '',
  eventType: 'meetup',
  mode: 'in-person',
  startAt: `2099-02-${String(n).padStart(2, '0')}T12:00:00.000Z`,
  endAt: `2099-02-${String(n).padStart(2, '0')}T13:00:00.000Z`,
  timezone: null,
  location: 'Athens',
  isOnline: false,
  meetingUrl: null,
  capacity: null,
  coverImageUrl: null,
  attendeesCount: 0,
  host: { id: 'host', displayName: 'Host', avatarUrl: null, role: 'organizer' },
  viewerRsvp: null,
});

const program: ProgramItem = {
  id: 'program-1',
  slug: 'launch-lab',
  title: 'Launch Lab',
  description: null,
  programType: 'accelerator',
  status: 'open',
  startDate: null,
  endDate: null,
  applicationDeadline: '2099-12-22T12:00:00.000Z',
  capacity: null,
  isRemote: false,
  location: 'Athens',
  industries: [],
  benefits: [],
  requirements: null,
  curriculum: null,
  settings: null,
  applicationCount: 0,
  participantCount: 0,
  coverImageUrl: null,
  organization: {
    id: 'org-1',
    name: 'Aegean Venture Lab',
    slug: 'aegean-venture-lab',
    logoUrl: null,
    organizationType: 'accelerator',
  },
  createdAt: '2098-01-01T00:00:00.000Z',
  updatedAt: '2098-01-01T00:00:00.000Z',
};

const update: FounderUpdate = {
  id: 'update-1',
  author: { id: 'u-followed', displayName: 'Followed Founder', headline: null, avatarUrl: null },
  mine: false,
  title: 'Founder update',
  body: 'A useful update',
  metrics: [],
  asks: [],
  visibility: 'followers',
  publicToken: null,
  milestoneId: null,
  createdAt: '2099-01-05T00:00:00.000Z',
};

const need = {
  id: 'need-1',
  kind: 'cofounder',
  title: 'Need a product designer',
  exists: '',
  goal: '',
  missing: 'Design support',
  offer: { role: 'designer', equity: null, hoursPerWeek: 4, scope: '' },
  category: 'design',
  place: null,
  isRemote: true,
  stage: 'open',
  commitment: 'part-time',
  projectRef: null,
  evidence: [],
  version: 1,
  history: [],
  outcome: 'open',
  closedReason: null,
  settledAt: null,
  expiresAt: null,
  createdAt: '2099-01-01T00:00:00.000Z',
  updatedAt: '2099-01-04T00:00:00.000Z',
  owner: { id: 'u-followed', displayName: 'Followed Owner', avatarUrl: null, headline: null, role: 'founder' },
  isMine: false,
  shareToken: null,
  shared: false,
  interestCount: 0,
  myThreadId: null,
  myThreadStep: null,
} as CommitmentCard;

const post = (id: string, authorId: string, authorName: string, content: string, createdAt: string): FeedPost => ({
  id,
  author: { id: authorId, displayName: authorName, role: 'founder' },
  type: 'update',
  content,
  likes: 0,
  comments: 0,
  shares: 0,
  isLiked: false,
  isBookmarked: false,
  createdAt,
});

const communityPost = post('p-com', 'u-community', 'Community Author', 'Community post', '2099-01-03T00:00:00.000Z');
const followedPost = post('p-fol', 'u-followed', 'Followed Author', 'Followed post', '2099-01-02T00:00:00.000Z');
const connectionPost = post('p-net', 'u-connection', 'Connection Author', 'Connection post', '2099-01-06T00:00:00.000Z');

function mount({ myPosts = [], lead }: { myPosts?: FeedPost[]; lead?: ReactNode } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <LanguagePreferenceProvider>
        <HomeFeedSection
          people={[]}
          shownAbove={new Set()}
          connectionOf={(id) => id === 'u-connection' ? 'connected' : 'none'}
          myId="me"
          myPosts={myPosts}
          lead={lead}
        />
      </LanguagePreferenceProvider>
    </QueryClientProvider>,
  );
}

function chooseTab(name: RegExp) {
  const tab = screen.getByRole('tab', { name });
  fireEvent.mouseDown(tab, { button: 0, ctrlKey: false });
  return tab;
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('cfb:language-display', 'primary-only');
  mocks.getMeProfile.mockReset().mockResolvedValue({ profile: null, hasCompletedOnboarding: true });
  mocks.searchProfiles.mockReset().mockResolvedValue({ hits: [], total: 0 });
  mocks.listEvents.mockReset().mockResolvedValue({ events: Array.from({ length: 9 }, (_, i) => event(i + 1)) });
  mocks.listPrograms.mockReset().mockResolvedValue({ programs: [program] });
  mocks.listCommitmentCards.mockReset().mockResolvedValue([need]);
  mocks.getFollowing.mockReset().mockResolvedValue([
    { id: 'u-followed', displayName: 'Followed Author', headline: null, avatarUrl: null },
  ]);
  mocks.getUpdatesFeed.mockReset().mockResolvedValue([update]);
  mocks.getPersonalizedFeed.mockReset().mockImplementation(async (params?: { scope?: string }) => (
    params?.scope === 'following'
      ? { posts: [connectionPost], hasMore: false }
      : { posts: [communityPost, followedPost], hasMore: false }
  ));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('HomeFeedSection wall (docs §173)', () => {
  it('mixes every wall kind, uses the feed event slice and explains the programme deadline', async () => {
    const { container } = mount();
    await screen.findByText('Founder update');
    for (const kind of ['update', 'need', 'event', 'program', 'post']) {
      expect(container.querySelector(`[data-feed-item="${kind}"]`)).toBeTruthy();
    }
    expect(screen.queryByText('Event 1')).toBeNull();
    expect(screen.queryByText('Event 2')).toBeNull();
    expect(screen.queryByText('Event 3')).toBeNull();
    expect(screen.getByText('Event 4')).toBeTruthy();
    expect(screen.getByRole('link', { name: /See the post Community Author/ }).getAttribute('href')).toBe('/feed?post=p-com');
    const programmeCard = container.querySelector('[data-feed-item="program"]') as HTMLElement;
    expect(programmeCard.textContent).toContain('open for applications until');
    expect(programmeCard.textContent).toContain('Aegean Venture Lab');
    expect(programmeCard.textContent).not.toContain('Aegean Venture Lab ·');
  });

  it('shows only network entries and explains each relationship', async () => {
    const { container } = mount();
    await screen.findByRole('tab', { name: /My network/ });
    chooseTab(/My network/);
    await screen.findByText('Connection post');
    expect(mocks.getPersonalizedFeed).toHaveBeenCalledWith({ limit: 6, scope: 'following' });
    expect(screen.getByText('Founder update')).toBeTruthy();
    expect(screen.getByText('Someone you follow is looking for help')).toBeTruthy();
    expect(screen.getByText('From a connection')).toBeTruthy();
    expect(screen.getByText('From someone you follow')).toBeTruthy();
    expect(screen.queryByText('Community post')).toBeNull();
    expect(container.querySelector('[data-feed-item="program"]')).toBeNull();
    expect(container.querySelector('[data-feed-item="event"]')).toBeNull();
  });

  it('keeps only programmes and events on Organisations', async () => {
    const { container } = mount();
    await screen.findByRole('tab', { name: /Organisations/ });
    chooseTab(/Organisations/);
    await screen.findByText('Launch Lab');
    const kinds = [...container.querySelectorAll('[data-feed-item]')].map((item) => item.getAttribute('data-feed-item'));
    expect(kinds.length).toBeGreaterThan(0);
    expect(kinds.every((kind) => kind === 'program' || kind === 'event')).toBe(true);
  });

  it('shows the network empty state and way to discover people', async () => {
    mocks.getUpdatesFeed.mockResolvedValue([]);
    mocks.listCommitmentCards.mockResolvedValue([]);
    mocks.getFollowing.mockResolvedValue([]);
    mocks.getPersonalizedFeed.mockImplementation(async (params?: { scope?: string }) => (
      params?.scope === 'following'
        ? { posts: [], hasMore: false }
        : { posts: [communityPost], hasMore: false }
    ));
    mount();
    await screen.findByRole('tab', { name: /My network/ });
    chooseTab(/My network/);
    expect(await screen.findByText('Nothing from your network yet')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Find people/ }).getAttribute('href')).toBe('/discover');
  });

  it('pins the reader’s own post first and labels it', async () => {
    const mine = post('p-mine', 'me', 'Fallback Name', 'My newest post', '2099-01-07T00:00:00.000Z');
    const { container } = mount({ myPosts: [mine] });
    await screen.findByText('My newest post');
    const cards = container.querySelectorAll('[data-feed-item]');
    expect(cards[0].textContent).toContain('My newest post');
    expect(within(cards[0] as HTMLElement).getByText('Your post')).toBeTruthy();
  });

  it('keeps other entries when the updates read fails and reports the partial failure', async () => {
    mocks.getUpdatesFeed.mockRejectedValue(new Error('offline'));
    const { container } = mount();
    expect((await screen.findByRole('alert')).textContent).toContain('Some updates could not be loaded.');
    expect(container.querySelector('[data-feed-item="need"]')).toBeTruthy();
    expect(container.querySelector('[data-feed-item="event"]')).toBeTruthy();
  });

  it('shows the lead only on For you', async () => {
    mount({ lead: <div>Assistant lead</div> });
    expect(await screen.findByText('Assistant lead')).toBeTruthy();
    chooseTab(/My network/);
    await waitFor(() => expect(screen.queryByText('Assistant lead')).toBeNull());
  });

  it('does not let a cached network post change For you', async () => {
    mount();
    await screen.findByText('Community post');
    expect(screen.queryByText('Connection post')).toBeNull();
    chooseTab(/My network/);
    expect(await screen.findByText('Connection post')).toBeTruthy();
    chooseTab(/For you/);
    await waitFor(() => expect(screen.queryByText('Connection post')).toBeNull());
    expect(screen.getByText('Community post')).toBeTruthy();
  });
});
