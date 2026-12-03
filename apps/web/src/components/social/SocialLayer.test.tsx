import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/toast';
import { LanguagePreferenceProvider } from '@/lib/i18n/LanguagePreferenceContext';
import type { SocialComment, SocialSummary, SocialThread } from '@/lib/social';
import { SocialComments } from './SocialComments';
import { SubjectFoot } from './SubjectFoot';

const mocks = vi.hoisted(() => ({
  listSocialComments: vi.fn(),
  addSocialComment: vi.fn(),
  likeSocialComment: vi.fn(),
  editSocialComment: vi.fn(),
  deleteSocialComment: vi.fn(),
  hideSocialComment: vi.fn(),
  getSocialSummary: vi.fn(),
  reactTo: vi.fn(),
  saveSubject: vi.fn(),
  listReactors: vi.fn(),
}));
vi.mock('@/lib/social', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/social')>()), ...mocks }));

const person = (id: string, displayName: string) => ({ id, displayName, avatarUrl: null, headline: null, role: null });
const comment = (over: Partial<SocialComment> & { id: string; content: string }): SocialComment => ({
  parentId: null,
  author: person('u-maria', 'Maria Kosta'),
  createdAt: '2099-01-03T01:00:00.000Z',
  editedAt: null,
  likes: 0,
  liked: false,
  hidden: false,
  mine: false,
  replies: [],
  ...over,
});
const thread = (over: Partial<SocialThread> = {}): SocialThread => ({ comments: [], total: 0, hasMore: false, word: 'like', canModerate: false, canWrite: true, ...over });
const summary = (over: Partial<SocialSummary> = {}): SocialSummary => ({ reactions: 0, reacted: false, comments: 0, saved: false, word: 'like', commentWord: 'like', views: null, mine: false, ...over });

function mount(node: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <LanguagePreferenceProvider>
        <ToastProvider>{node}</ToastProvider>
      </LanguagePreferenceProvider>
    </QueryClientProvider>,
  );
}

/** Radix menus open on a pointer press followed by Enter in jsdom. */
function openMenu(trigger: HTMLElement) {
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
  fireEvent.keyDown(trigger, { key: 'Enter' });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

beforeEach(() => {
  for (const fn of Object.values(mocks)) fn.mockReset();
  mocks.listSocialComments.mockResolvedValue(thread());
  mocks.getSocialSummary.mockResolvedValue({ items: {} });
  mocks.listReactors.mockResolvedValue({ people: [], total: 0 });
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});

describe('the shared foot under a founder update (docs §189)', () => {
  it('reads its own counts, and a reaction changes the count at once', async () => {
    mocks.getSocialSummary.mockResolvedValue({ items: { 'update:u1': summary({ reactions: 9, comments: 2 }) } });
    mocks.reactTo.mockResolvedValue({ reacted: true, reactions: 10, word: 'like' });
    mount(<SubjectFoot subject={{ kind: 'update', id: 'u1' }} />);
    expect(await screen.findByText('9 likes')).toBeTruthy();
    expect(screen.getByText('2 comments')).toBeTruthy();
    const like = screen.getByRole('button', { name: /^Like/ });
    expect(like.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(like);
    await waitFor(() => expect(mocks.reactTo).toHaveBeenCalledWith({ kind: 'update', id: 'u1' }));
    expect(await screen.findByText('10 likes')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Like/ }).getAttribute('aria-pressed')).toBe('true');
  });

  it('says «Συγχαρητήρια» on a milestone, and tells only the author how many saw it', async () => {
    mocks.getSocialSummary.mockResolvedValue({ items: { 'update:u2': summary({ reactions: 3, word: 'congrats', mine: true, views: 37 }) } });
    mount(<SubjectFoot subject={{ kind: 'update', id: 'u2' }} />);
    expect(await screen.findByText('3 congratulations')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Congratulate/ })).toBeTruthy();
    expect(screen.getByText('37 saw it')).toBeTruthy();
  });

  it('opens who reacted from the count', async () => {
    mocks.getSocialSummary.mockResolvedValue({ items: { 'event:e1': summary({ reactions: 2 }) } });
    mocks.listReactors.mockResolvedValue({ people: [person('u-a', 'Nikos Pappas'), person('u-b', 'Eleni Vlachou')], total: 2 });
    mount(<SubjectFoot subject={{ kind: 'event', id: 'e1' }} />);
    fireEvent.click(await screen.findByText('2 likes'));
    expect(await screen.findByText('Nikos Pappas')).toBeTruthy();
    expect(screen.getByText('Eleni Vlachou')).toBeTruthy();
    expect(mocks.listReactors).toHaveBeenCalledWith({ kind: 'event', id: 'e1' });
  });

  it('opens the conversation from the comment count', async () => {
    mocks.getSocialSummary.mockResolvedValue({ items: { 'need:n1': summary({ comments: 1 }) } });
    mocks.listSocialComments.mockResolvedValue(thread({ comments: [comment({ id: 'c1', content: 'Is it remote?' })], total: 1 }));
    mount(<SubjectFoot subject={{ kind: 'need', id: 'n1' }} />);
    fireEvent.click(await screen.findByText('1 comment'));
    expect(await screen.findByText('Is it remote?')).toBeTruthy();
  });
});

describe('the shared conversation (docs §189)', () => {
  it('threads a reply under its comment and sends it with its parent', async () => {
    mocks.listSocialComments.mockResolvedValue(thread({
      comments: [comment({ id: 'c1', content: 'Is it in English?', replies: [comment({ id: 'r1', parentId: 'c1', content: 'Yes, both', author: person('u-e', 'Elena') })] })],
      total: 2,
    }));
    mocks.addSocialComment.mockImplementation(async (_s: unknown, content: string, parentId?: string | null) => ({ comment: comment({ id: 'r2', parentId: parentId ?? null, content, mine: true, author: person('me', 'Alex') }) }));
    const onCountChange = vi.fn();
    mount(<SocialComments subject={{ kind: 'event', id: 'e1' }} total={2} onCountChange={onCountChange} />);
    const first = (await screen.findByText('Is it in English?')).closest('li') as HTMLElement;
    expect(within(first).getByText('Yes, both')).toBeTruthy();
    fireEvent.click(within(first).getAllByRole('button', { name: /^Reply/ })[0]);
    fireEvent.change(within(first).getByRole('textbox', { name: /Reply to Maria Kosta/ }), { target: { value: 'Thank you!' } });
    fireEvent.click(within(first).getByRole('button', { name: /Post reply/ }));
    await waitFor(() => expect(mocks.addSocialComment).toHaveBeenCalledWith({ kind: 'event', id: 'e1' }, 'Thank you!', 'c1'));
    expect(await within(first).findByText('Thank you!')).toBeTruthy();
    expect(onCountChange).toHaveBeenCalledWith(1);
  });

  it('says «Χρήσιμο» under a question and counts who found it useful', async () => {
    mocks.listSocialComments.mockResolvedValue(thread({ comments: [comment({ id: 'c1', content: 'Charge for the pilot' })], total: 1, word: 'useful' }));
    mocks.likeSocialComment.mockResolvedValue({ liked: true, likes: 1 });
    mount(<SocialComments subject={{ kind: 'post', id: 'p1' }} total={1} />);
    const useful = await screen.findByRole('button', { name: /^Useful/ });
    fireEvent.click(useful);
    await waitFor(() => expect(mocks.likeSocialComment).toHaveBeenCalledWith('c1'));
    // The count rides on the word; the sentence is its title.
    await waitFor(() => expect(screen.getByRole('button', { name: /^Useful/ }).textContent).toContain('· 1'));
    expect(screen.getByRole('button', { name: /^Useful/ }).getAttribute('title')).toContain('1 found it useful');
  });

  it('lets the writer edit and delete their own comment', async () => {
    mocks.listSocialComments.mockResolvedValue(thread({ comments: [comment({ id: 'c1', content: 'Congrats', mine: true })], total: 1 }));
    mocks.editSocialComment.mockResolvedValue({ comment: comment({ id: 'c1', content: 'Congrats, Maria!', mine: true, editedAt: '2099-01-03T02:00:00.000Z' }) });
    mocks.deleteSocialComment.mockResolvedValue({ ok: true, removed: 1 });
    const onCountChange = vi.fn();
    mount(<SocialComments subject={{ kind: 'post', id: 'p1' }} total={1} onCountChange={onCountChange} />);
    await screen.findByText('Congrats');
    openMenu(screen.getByRole('button', { name: /More actions for comment/ }));
    fireEvent.click(await screen.findByRole('menuitem', { name: /Edit/ }));
    fireEvent.change(screen.getByRole('textbox', { name: /Edit your comment/ }), { target: { value: 'Congrats, Maria!' } });
    fireEvent.click(screen.getByRole('button', { name: /Save the comment/ }));
    await waitFor(() => expect(mocks.editSocialComment).toHaveBeenCalledWith('c1', 'Congrats, Maria!'));
    expect(await screen.findByText('Congrats, Maria!')).toBeTruthy();
    expect(screen.getByText('edited')).toBeTruthy();
    openMenu(screen.getByRole('button', { name: /More actions for comment/ }));
    fireEvent.click(await screen.findByRole('menuitem', { name: /Delete/ }));
    await waitFor(() => expect(mocks.deleteSocialComment).toHaveBeenCalledWith('c1'));
    await waitFor(() => expect(screen.queryByText('Congrats, Maria!')).toBeNull());
    expect(onCountChange).toHaveBeenCalledWith(-1);
  });

  it('lets the author of what was answered hide a comment from everyone else', async () => {
    mocks.listSocialComments.mockResolvedValue(thread({ comments: [comment({ id: 'c1', content: 'Buy my course' })], total: 1, canModerate: true }));
    mocks.hideSocialComment.mockResolvedValue({ hidden: true });
    const onCountChange = vi.fn();
    mount(<SocialComments subject={{ kind: 'update', id: 'u1' }} total={1} onCountChange={onCountChange} />);
    await screen.findByText('Buy my course');
    openMenu(screen.getByRole('button', { name: /More actions for comment/ }));
    fireEvent.click(await screen.findByRole('menuitem', { name: /Hide from everyone/ }));
    await waitFor(() => expect(mocks.hideSocialComment).toHaveBeenCalledWith('c1', true));
    expect(await screen.findByText('hidden from others')).toBeTruthy();
    expect(onCountChange).toHaveBeenCalledWith(-1);
  });

  it('reads on with «Περισσότερα σχόλια», after the last comment shown', async () => {
    mocks.listSocialComments
      .mockResolvedValueOnce(thread({ comments: [comment({ id: 'c1', content: 'First' })], total: 2, hasMore: true }))
      .mockResolvedValueOnce(thread({ comments: [comment({ id: 'c2', content: 'Second' })], total: 2, hasMore: false }));
    mount(<SocialComments subject={{ kind: 'program', id: 'pr1' }} total={2} />);
    fireEvent.click(await screen.findByRole('button', { name: /More comments/ }));
    expect(await screen.findByText('Second')).toBeTruthy();
    expect(mocks.listSocialComments).toHaveBeenLastCalledWith({ kind: 'program', id: 'pr1' }, 'c1');
  });

  it('asks a reader of a public group to join before answering', async () => {
    mocks.listSocialComments.mockResolvedValue(thread({ comments: [comment({ id: 'c1', content: 'Welcome' })], total: 1, canWrite: false }));
    mount(<SocialComments subject={{ kind: 'group_post', id: 'gp1' }} total={1} />);
    expect(await screen.findByText('Join the group to answer here.')).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: /Write a comment/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Reply/ })).toBeNull();
  });
});
