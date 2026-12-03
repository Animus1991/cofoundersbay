import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EventItem, FeedPost, ProgramItem } from '@/lib/api';
import type { CommitmentCard } from '@/lib/commitments-api';
import type { FounderUpdate } from '@/lib/updates-api';
import { LanguagePreferenceProvider } from '@/lib/i18n/LanguagePreferenceContext';
import { ToastProvider } from '@/components/ui/toast';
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
  // §188: acting in place, and the reader's say over the wall.
  getFeedPreferences: vi.fn(),
  getMyPrograms: vi.fn(),
  rsvpEvent: vi.fn(),
  sendConnectionRequest: vi.fn(),
  applyToProgram: vi.fn(),
  recordFeedInteraction: vi.fn(),
  setFeedAuthorQuiet: vi.fn(),
  setFeedEntryDismissed: vi.fn(),
  listFeedComments: vi.fn(),
  addFeedComment: vi.fn(),
  // §189: the shared conversation and the counts under every entry.
  listSocialComments: vi.fn(),
  addSocialComment: vi.fn(),
  getSocialSummary: vi.fn(),
  reactTo: vi.fn(),
  listConnectionRequests: vi.fn(),
  expressCommitmentInterest: vi.fn(),
  getInterestBudget: vi.fn(),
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
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  getMeProfile: mocks.getMeProfile,
  getPersonalizedFeed: mocks.getPersonalizedFeed,
  listEvents: mocks.listEvents,
  listPrograms: mocks.listPrograms,
  searchProfiles: mocks.searchProfiles,
  getFeedPreferences: mocks.getFeedPreferences,
  getMyPrograms: mocks.getMyPrograms,
  rsvpEvent: mocks.rsvpEvent,
  sendConnectionRequest: mocks.sendConnectionRequest,
  applyToProgram: mocks.applyToProgram,
  recordFeedInteraction: mocks.recordFeedInteraction,
  setFeedAuthorQuiet: mocks.setFeedAuthorQuiet,
  setFeedEntryDismissed: mocks.setFeedEntryDismissed,
  listFeedComments: mocks.listFeedComments,
  addFeedComment: mocks.addFeedComment,
  listConnectionRequests: mocks.listConnectionRequests,
}));
vi.mock('@/lib/social', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/social')>()),
  listSocialComments: mocks.listSocialComments,
  addSocialComment: mocks.addSocialComment,
  getSocialSummary: mocks.getSocialSummary,
  reactTo: mocks.reactTo,
}));
vi.mock('@/lib/commitments-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/commitments-api')>()),
  listCommitmentCards: mocks.listCommitmentCards,
  expressCommitmentInterest: mocks.expressCommitmentInterest,
  getInterestBudget: mocks.getInterestBudget,
}));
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
  rowOptions: () => [],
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

function mount({ myPosts = [], lead, people = [] }: { myPosts?: FeedPost[]; lead?: ReactNode; people?: Parameters<typeof HomeFeedSection>[0]['people'] } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <LanguagePreferenceProvider>
        <ToastProvider>
          <HomeFeedSection
            people={people}
            shownAbove={new Set()}
            connectionOf={(id) => id === 'u-connection' ? 'connected' : 'none'}
            myId="me"
            myPosts={myPosts}
            lead={lead}
          />
        </ToastProvider>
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
  sessionStorage.clear();
  localStorage.setItem('cfb:language-display', 'primary-only');
  mocks.getFeedPreferences.mockReset().mockResolvedValue({ topics: [], roles: [], contentTypes: [], interactionWeights: { likes: 1, comments: 1, shares: 1, bookmarks: 1 }, timeDecayHours: 72, diversityBoost: 0.2, quietAuthors: [], dismissed: [] });
  mocks.getMyPrograms.mockReset().mockResolvedValue({ programs: [] });
  mocks.rsvpEvent.mockReset().mockImplementation(async (_id: string, status: string) => ({ ok: true, status }));
  mocks.sendConnectionRequest.mockReset().mockResolvedValue({ connection: { id: 'c-1' } });
  mocks.applyToProgram.mockReset().mockResolvedValue({ participant: { id: 'pp-1' } });
  mocks.recordFeedInteraction.mockReset().mockResolvedValue({ ok: true });
  mocks.setFeedAuthorQuiet.mockReset().mockResolvedValue({});
  mocks.setFeedEntryDismissed.mockReset().mockResolvedValue({});
  mocks.listFeedComments.mockReset().mockResolvedValue({ comments: [] });
  mocks.listSocialComments.mockReset().mockResolvedValue({ comments: [], total: 0, hasMore: false, word: 'like', canModerate: false, canWrite: true });
  mocks.addSocialComment.mockReset().mockImplementation(async (_subject: unknown, content: string, parentId?: string | null) => ({
    comment: { id: 'c-new', parentId: parentId ?? null, content, createdAt: '2099-01-08T00:00:00.000Z', editedAt: null, likes: 0, liked: false, hidden: false, mine: true, replies: [], author: { id: 'me', displayName: 'Alex Reader', avatarUrl: null, headline: null, role: null } },
  }));
  mocks.getSocialSummary.mockReset().mockResolvedValue({ items: {} });
  mocks.reactTo.mockReset().mockResolvedValue({ reacted: true, reactions: 1, word: 'like' });
  mocks.addFeedComment.mockReset().mockImplementation(async (postId: string, content: string) => ({ comment: { id: 'c-new', postId, content, createdAt: '2099-01-08T00:00:00.000Z', author: { id: 'me', displayName: 'Alex Reader' } } }));
  mocks.listConnectionRequests.mockReset().mockResolvedValue({ connections: [] });
  mocks.expressCommitmentInterest.mockReset().mockResolvedValue({ threadId: 't-1' });
  mocks.getInterestBudget.mockReset().mockResolvedValue({ budget: 5, waiting: 0, left: 5 });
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

describe('HomeFeedSection: answered where it is read (docs §188)', () => {
  const liked = { ...communityPost, likes: 47, comments: 12 };

  it('shows who answered a post and lets the reader like and save it in place', async () => {
    mocks.getPersonalizedFeed.mockResolvedValue({ posts: [liked], hasMore: false });
    const { container } = mount();
    const card = (await screen.findByText('Community post')).closest('[data-feed-item]') as HTMLElement;
    expect(card.querySelector('[data-post-counts]')?.textContent).toMatch(/^47 likes.*12 comments$/);
    fireEvent.click(within(card).getByRole('button', { name: /^Like/ }));
    await waitFor(() => expect(mocks.recordFeedInteraction).toHaveBeenCalledWith({ postId: 'p-com', interaction: 'like' }));
    await waitFor(() => expect(within(card).getByRole('button', { name: /^Like/ }).getAttribute('aria-pressed')).toBe('true'));
    expect(card.querySelector('[data-post-counts]')?.textContent).toContain('48 likes');
    fireEvent.click(within(card).getByRole('button', { name: /Save post/ }));
    await waitFor(() => expect(mocks.recordFeedInteraction).toHaveBeenCalledWith({ postId: 'p-com', interaction: 'bookmark' }));
    // The card's controls are not the card's link.
    expect(card.querySelector('[data-feed-open]')?.textContent).toBe('See the post');
    expect(container.querySelector('[data-feed-open] button')).toBeNull();
  });

  it('puts the like back and says so when the server refuses it', async () => {
    mocks.getPersonalizedFeed.mockResolvedValue({ posts: [liked], hasMore: false });
    mocks.recordFeedInteraction.mockRejectedValueOnce(new Error('offline'));
    mount();
    const card = (await screen.findByText('Community post')).closest('[data-feed-item]') as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: /^Like/ }));
    expect(await screen.findByText('Could not record the like')).toBeTruthy();
    await waitFor(() => expect(within(card).getByRole('button', { name: /^Like/ }).getAttribute('aria-pressed')).toBe('false'));
    expect(card.querySelector('[data-post-counts]')?.textContent).toContain('47 likes');
  });

  it('opens the conversation under a post and keeps a new comment', async () => {
    mocks.getPersonalizedFeed.mockResolvedValue({ posts: [liked], hasMore: false });
    mocks.listSocialComments.mockResolvedValue({
      comments: [{ id: 'c1', parentId: null, content: 'Same here', createdAt: '2099-01-03T01:00:00.000Z', editedAt: null, likes: 0, liked: false, hidden: false, mine: false, replies: [], author: { id: 'u-b', displayName: 'Sofia', avatarUrl: null, headline: null, role: null } }],
      total: 12, hasMore: false, word: 'like', canModerate: false, canWrite: true,
    });
    mount();
    const card = (await screen.findByText('Community post')).closest('[data-feed-item]') as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: /^Comment/ }));
    expect(await within(card).findByText('Same here')).toBeTruthy();
    // One of twelve: said, not left as a gap.
    expect(within(card).getByText('Showing 1 of 12 comments.')).toBeTruthy();
    fireEvent.change(within(card).getByRole('textbox', { name: /Write a comment/ }), { target: { value: 'Congratulations!' } });
    fireEvent.click(within(card).getByRole('button', { name: /Post comment/ }));
    // The shared conversation (docs §189).
    await waitFor(() => expect(mocks.addSocialComment).toHaveBeenCalledWith({ kind: 'post', id: 'p-com' }, 'Congratulations!', null));
    expect(await within(card).findByText('Congratulations!')).toBeTruthy();
    await waitFor(() => expect(card.querySelector('[data-post-counts]')?.textContent).toContain('13 comments'));
  });

  it('shows a post’s pictures and link where the post is read, not as a side cover', async () => {
    mocks.getPersonalizedFeed.mockResolvedValue({ posts: [{ ...communityPost, images: ['https://img.example/a.jpg', 'https://img.example/b.jpg'], link: { url: 'https://www.harbor.example/deck', title: 'harbor.example' } }], hasMore: false });
    mount();
    const card = (await screen.findByText('Community post')).closest('[data-feed-item]') as HTMLElement;
    expect(card.querySelectorAll('[data-post-media] img')).toHaveLength(2);
    const link = card.querySelector('[data-post-link]') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('https://www.harbor.example/deck');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  it('answers an event, a need, a person and a programme in place', async () => {
    mocks.listPrograms.mockResolvedValue({ programs: [{ ...program, status: 'active', applicationCount: 12 }] });
    mocks.listEvents.mockResolvedValue({ events: Array.from({ length: 4 }, (_, i) => ({ ...event(i + 1), attendeesCount: 23 })) });
    mocks.listCommitmentCards.mockResolvedValue([{ ...need, interestCount: 4 }]);
    mount({ people: [{ userId: 'u-fit', displayName: 'Fitting Person', headline: 'Designer', avatarUrl: null } as never] });
    const eventCard = (await screen.findByText('Event 4')).closest('[data-feed-item]') as HTMLElement;
    expect(eventCard.textContent).toContain('23 going');
    fireEvent.click(within(eventCard).getByRole('button', { name: /I’ll go: Event 4/ }));
    await waitFor(() => expect(mocks.rsvpEvent).toHaveBeenCalledWith('event-4', 'going'));
    expect(await within(eventCard).findByText('Going')).toBeTruthy();
    expect(eventCard.textContent).toContain('24 going');

    const needCard = screen.getByText('Need a product designer').closest('[data-feed-item]') as HTMLElement;
    expect(needCard.textContent).toContain('4 interested');
    fireEvent.click(within(needCard).getByRole('button', { name: /I’m interested: Need a product designer/ }));
    fireEvent.change(within(needCard).getByRole('textbox', { name: /What you bring/ }), { target: { value: 'I shipped two design systems.' } });
    fireEvent.click(within(needCard).getByRole('button', { name: /Send interest/ }));
    await waitFor(() => expect(mocks.expressCommitmentInterest).toHaveBeenCalledWith('need-1', 'I shipped two design systems.'));
    expect(await within(needCard).findByText('Sent')).toBeTruthy();

    const personCard = screen.getByText('Fitting Person').closest('[data-feed-item]') as HTMLElement;
    fireEvent.click(within(personCard).getByRole('button', { name: /Connect: Fitting Person/ }));
    await waitFor(() => expect(mocks.sendConnectionRequest).toHaveBeenCalledWith({ receiverId: 'u-fit' }));
    expect(await within(personCard).findByText('Sent')).toBeTruthy();

    const programCard = (await screen.findByText('Launch Lab')).closest('[data-feed-item]') as HTMLElement;
    expect(programCard.textContent).toContain('12 applications');
    fireEvent.click(within(programCard).getByRole('button', { name: /Apply: Launch Lab/ }));
    fireEvent.click(within(programCard).getByRole('button', { name: /Send the application/ }));
    await waitFor(() => expect(mocks.applyToProgram).toHaveBeenCalledWith('program-1', undefined));
    expect(await within(programCard).findByText('Applied')).toBeTruthy();
  });

  it('keeps an interest note free of contact details, as the need page does', async () => {
    mount();
    const needCard = (await screen.findByText('Need a product designer')).closest('[data-feed-item]') as HTMLElement;
    fireEvent.click(within(needCard).getByRole('button', { name: /I’m interested/ }));
    fireEvent.change(within(needCard).getByRole('textbox', { name: /What you bring/ }), { target: { value: 'Mail me at someone@example.com' } });
    expect((within(needCard).getByRole('button', { name: /Send interest/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('hides a post with Undo in its place, and asks for less from a member', async () => {
    mount();
    const card = (await screen.findByText('Community post')).closest('[data-feed-item]') as HTMLElement;
    const menuOf = (name: RegExp, within_: HTMLElement) => {
      const trigger = within(within_).getByRole('button', { name });
      fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
      fireEvent.keyDown(trigger, { key: 'Enter' });
    };
    menuOf(/More actions for Community Author/, card);
    fireEvent.click(await screen.findByRole('menuitem', { name: /Not interested/ }));
    await waitFor(() => expect(mocks.recordFeedInteraction).toHaveBeenCalledWith({ postId: 'p-com', interaction: 'hide' }));
    expect(await screen.findByText('You won’t see this here again.')).toBeTruthy();
    expect(screen.queryByText('Community post')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(mocks.recordFeedInteraction).toHaveBeenCalledWith({ postId: 'p-com', interaction: 'unhide' }));
    expect(await screen.findByText('Community post')).toBeTruthy();

    const needCard = screen.getByText('Need a product designer').closest('[data-feed-item]') as HTMLElement;
    menuOf(/More actions for Need a product designer/, needCard);
    fireEvent.click(await screen.findByRole('menuitem', { name: /Less from this member/ }));
    await waitFor(() => expect(mocks.setFeedAuthorQuiet).toHaveBeenCalledWith('u-followed', true));
    expect(await screen.findByText('You’ll see less from this member.')).toBeTruthy();
  });

  it('leaves out what the reader dismissed, and puts a quiet member’s entries last', async () => {
    mocks.getFeedPreferences.mockResolvedValue({ quietAuthors: ['u-community'], dismissed: ['need:need-1', 'event:event-4'] });
    const { container } = mount();
    await screen.findByText('Founder update');
    expect(screen.queryByText('Need a product designer')).toBeNull();
    expect(screen.queryByText('Event 4')).toBeNull();
    const posts = [...container.querySelectorAll('[data-feed-item="post"]')].map((el) => el.textContent ?? '');
    expect(posts.findIndex((t) => t.includes('Followed post'))).toBeLessThan(posts.findIndex((t) => t.includes('Community post')));
  });

  it('draws one line where what arrived since the last visit ends', async () => {
    localStorage.setItem('cfb.home.lastVisit', String(Date.parse('2099-01-02T12:00:00.000Z')));
    const { container } = mount();
    await screen.findByText('Community post');
    const line = container.querySelector('[data-feed-since]') as HTMLElement;
    expect(line.textContent).toBe('From before your last visit');
    const order = [...container.querySelectorAll('[data-feed-item], [data-feed-since]')].map((el) => el.getAttribute('data-feed-item') ?? 'line');
    const at = order.indexOf('line');
    // The update (5 Jan), the need (4 Jan) and the community post (3 Jan) are new; the rest came before.
    expect(order.slice(0, at).sort()).toEqual(['need', 'post', 'update']);
    expect(container.textContent?.indexOf('Followed post')).toBeGreaterThan(container.textContent?.indexOf('From before your last visit') ?? 0);
  });

  it('reveals more as the reader scrolls, then hands over to the Feed', async () => {
    let seen: ((entries: Array<{ isIntersecting: boolean }>) => void) | null = null;
    class Watcher {
      constructor(cb: (entries: Array<{ isIntersecting: boolean }>) => void) { seen = cb; }
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal('IntersectionObserver', Watcher);
    const { container } = mount();
    await screen.findByText('Founder update');
    expect(container.querySelectorAll('[data-feed-item]')).toHaveLength(8);
    act(() => { seen?.([{ isIntersecting: true }]); });
    await waitFor(() => expect(container.querySelectorAll('[data-feed-item]').length).toBeGreaterThan(8));
    const more = screen.queryByRole('button', { name: /Show \d+ more/ });
    if (more) fireEvent.click(more);
    const next = await screen.findByRole('link', { name: /Continue in the Feed/ });
    expect(next.getAttribute('href')).toBe('/feed');
    vi.unstubAllGlobals();
  });

  it('reads the next page of posts as the reader nears the end', async () => {
    mocks.getPersonalizedFeed.mockImplementation(async (params?: { offset?: number; scope?: string }) => (
      params?.offset ? { posts: [post('p-old', 'u-old', 'Older Author', 'An older post', '2098-12-01T00:00:00.000Z')], hasMore: false } : { posts: [communityPost, followedPost], hasMore: true }
    ));
    mount();
    await screen.findByText('Founder update');
    fireEvent.click(screen.getByRole('button', { name: /^Show \d+ more/ }));
    fireEvent.click(await screen.findByRole('button', { name: /^Show more/ }));
    await waitFor(() => expect(mocks.getPersonalizedFeed).toHaveBeenCalledWith({ limit: 6, offset: 2 }));
    expect(await screen.findByText('An older post')).toBeTruthy();
  });

  it('says posts written since the wall was read, and shows them only when asked', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      mount();
      await screen.findByText('Community post');
      const fresh = post('p-new', 'u-new', 'New Author', 'Just posted', '2099-01-09T00:00:00.000Z');
      mocks.getPersonalizedFeed.mockResolvedValue({ posts: [fresh, communityPost, followedPost], hasMore: false });
      await act(async () => { vi.advanceTimersByTime(60_000); });
      const pill = await screen.findByRole('button', { name: /1 new post/ });
      // Nothing moved by itself.
      expect(screen.queryByText('Just posted')).toBeNull();
      fireEvent.click(pill);
      expect(await screen.findByText('Just posted')).toBeTruthy();
      await waitFor(() => expect(screen.queryByRole('button', { name: /new post/ })).toBeNull());
    } finally {
      vi.useRealTimers();
    }
  });
});

