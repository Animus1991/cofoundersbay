import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render as rtlRender, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FeedPostComposer, readLink } from './FeedPostComposer';

const uploads = vi.hoisted(() => ({
  uploadFeedMedia: vi.fn(),
  // §190: the audiences the composer offers, and the members «@» finds.
  getFeedAudiences: vi.fn(async () => ({ spaces: [{ id: 't1', name: 'Harbor Labs' }], groups: [{ id: 'g1', name: 'Athens Founders' }] })),
  searchProfiles: vi.fn(async () => ({ hits: [{ id: 'h1', userId: 'u-maria', displayName: 'Maria Kosta', headline: 'Founder', bio: null, location: null, role: 'founder', skillNames: [] }], total: 1 })),
}));
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  uploadFeedMedia: uploads.uploadFeedMedia,
  getFeedAudiences: uploads.getFeedAudiences,
  searchProfiles: uploads.searchProfiles,
}));

/** The composer reads the author's audiences and the members it can name: a query client per test. */
function render(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return rtlRender(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const box = () => screen.getByRole('textbox', { name: /Write a post/ }) as HTMLTextAreaElement;

describe('FeedPostComposer', () => {
  it('takes the assistant’s draft: the words, the kind and a notice, and posts nothing by itself (docs §173)', async () => {
    window.sessionStorage.setItem('cfb_form_draft:post', JSON.stringify({ fields: { content: 'We signed our first pilot.', type: 'question' }, at: Date.now() }));
    const onPost = vi.fn();
    render(<FeedPostComposer onPost={onPost} />);
    await waitFor(() => expect(box().value).toBe('We signed our first pilot.'));
    expect(screen.getByRole('button', { name: /Question\. Ερώτηση/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('status').textContent).toMatch(/The assistant filled in 2 fields/);
    expect(onPost).not.toHaveBeenCalled();
  });

  it('reads as a field by its soft fill, one line at rest', () => {
    render(<FeedPostComposer onPost={vi.fn()} />);
    expect(box().className).toMatch(/bg-muted\/60/);
    expect(box().getAttribute('rows')).toBe('1');
  });

  it('offers all five types with bilingual names and posts the chosen one', async () => {
    const onPost = vi.fn();
    render(<FeedPostComposer onPost={onPost} />);
    fireEvent.focus(box());
    for (const n of [/Update/, /Milestone/, /Question/, /Announcement/, /Achievement/]) expect(screen.getByRole('button', { name: n })).toBeTruthy();
    const q = screen.getByRole('button', { name: /Question\. Ερώτηση/ });
    fireEvent.click(q);
    expect(q.getAttribute('aria-pressed')).toBe('true');
    fireEvent.change(box(), { target: { value: 'Anyone tried Stripe Atlas?' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post/ }));
    await waitFor(() => expect(onPost).toHaveBeenCalledWith('Anyone tried Stripe Atlas?', 'question'));
    await waitFor(() => expect(box().value).toBe(''));
  });

  it('keeps the draft and shows inline feedback when onPost throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<FeedPostComposer onPost={() => { throw new Error('boom'); }} />);
    fireEvent.focus(box());
    fireEvent.change(box(), { target: { value: 'Draft text' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post/ }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/draft is still here/));
    expect(box().value).toBe('Draft text');
  });

  it('wraps the toolbar and draws no frame around the text being written (docs §172)', () => {
    render(<FeedPostComposer onPost={vi.fn()} />);
    fireEvent.focus(box());
    expect(box().className).not.toMatch(/focus-visible:ring-2|focus:ring-2/);
    expect(screen.getByRole('group', { name: /Post type/ }).parentElement?.className).toMatch(/flex-wrap/);
    // Attachments work now (docs §188): neither button is a disabled promise.
    expect((screen.getByRole('button', { name: /Attach an image/ }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole('button', { name: /Attach a link/ }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('FeedPostComposer attachments (docs §188)', () => {
  it('reads a web address as typed, and refuses what is not one', () => {
    expect(readLink('harbor.example/deck')).toBe('https://harbor.example/deck');
    expect(readLink('https://www.harbor.example')).toBe('https://www.harbor.example/');
    expect(readLink('javascript:alert(1)')).toBeNull();
    expect(readLink('not a link')).toBeNull();
    expect(readLink('  ')).toBeNull();
  });

  it('posts a link with the words, and says so when it is not a web address', async () => {
    const onPost = vi.fn();
    render(<FeedPostComposer onPost={onPost} />);
    fireEvent.focus(box());
    fireEvent.change(box(), { target: { value: 'Our deck' } });
    fireEvent.click(screen.getByRole('button', { name: /Attach a link/ }));
    const field = screen.getByRole('textbox', { name: /^Link/ });
    fireEvent.change(field, { target: { value: 'not a link' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post/ }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/not a web address/);
    expect(onPost).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: 'harbor.example/deck' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post/ }));
    await waitFor(() => expect(onPost).toHaveBeenCalledWith('Our deck', 'update', { link: 'https://harbor.example/deck' }));
  });

  it('uploads pictures, shows them with Remove, and posts what uploaded', async () => {
    uploads.uploadFeedMedia.mockReset()
      .mockResolvedValueOnce({ upload: { id: 'u1', url: '/uploads/feed_1.png' } })
      .mockResolvedValueOnce({ upload: { id: 'u2', url: '/uploads/feed_2.png' } });
    const onPost = vi.fn();
    const { container } = render(<FeedPostComposer onPost={onPost} />);
    fireEvent.focus(box());
    fireEvent.change(box(), { target: { value: 'Pilot day' } });
    const input = container.querySelector('[data-composer-file]') as HTMLInputElement;
    const files = [new File(['a'], 'a.png', { type: 'image/png' }), new File(['b'], 'b.png', { type: 'image/png' })];
    fireEvent.change(input, { target: { files } });
    await waitFor(() => expect(uploads.uploadFeedMedia).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(container.querySelectorAll('[data-composer-pictures] li')).toHaveLength(2));
    fireEvent.click(screen.getByRole('button', { name: /Remove picture 2/ }));
    expect(container.querySelectorAll('[data-composer-pictures] li')).toHaveLength(1);
    await waitFor(() => expect((screen.getByRole('button', { name: /^Post/ }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: /^Post/ }));
    await waitFor(() => expect(onPost).toHaveBeenCalledWith('Pilot day', 'update', { mediaUrls: ['/uploads/feed_1.png'] }));
  });

  it('keeps a post to four pictures and says why', async () => {
    uploads.uploadFeedMedia.mockReset().mockImplementation(async (file: File) => ({ upload: { id: file.name, url: `/uploads/${file.name}` } }));
    const { container } = render(<FeedPostComposer onPost={vi.fn()} />);
    fireEvent.focus(box());
    const input = container.querySelector('[data-composer-file]') as HTMLInputElement;
    const files = Array.from({ length: 5 }, (_, i) => new File(['x'], `p${i}.png`, { type: 'image/png' }));
    fireEvent.change(input, { target: { files } });
    await waitFor(() => expect(container.querySelectorAll('[data-composer-pictures] li')).toHaveLength(4));
    expect(screen.getByText(/at most 4 pictures/)).toBeTruthy();
    expect((screen.getByRole('button', { name: /Attach an image/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('FeedPostComposer audience and names (docs §190)', () => {
  it('writes for the reader’s connections when asked, and names the audience on its button', async () => {
    const onPost = vi.fn();
    render(<FeedPostComposer onPost={onPost} />);
    fireEvent.focus(box());
    const audience = screen.getByRole('button', { name: /Who sees it: Everyone/ });
    fireEvent.pointerDown(audience, { button: 0, ctrlKey: false });
    fireEvent.keyDown(audience, { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitemradio', { name: /My connections/ }));
    expect(screen.getByRole('button', { name: /Who sees it: My connections/ })).toBeTruthy();
    fireEvent.change(box(), { target: { value: 'Only for my network' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post/ }));
    await waitFor(() => expect(onPost).toHaveBeenCalledWith('Only for my network', 'update', { visibility: 'connections_only' }));
  });

  it('offers the author’s groups, and posts into one', async () => {
    const onPost = vi.fn();
    render(<FeedPostComposer onPost={onPost} />);
    fireEvent.focus(box());
    const audience = screen.getByRole('button', { name: /Who sees it/ });
    fireEvent.pointerDown(audience, { button: 0, ctrlKey: false });
    fireEvent.keyDown(audience, { key: 'Enter' });
    expect(await screen.findByRole('menuitemradio', { name: /Members of Harbor Labs/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Group: Athens Founders/ }));
    fireEvent.change(box(), { target: { value: 'Hello group' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post/ }));
    await waitFor(() => expect(onPost).toHaveBeenCalledWith('Hello group', 'update', { groupId: 'g1' }));
  });

  it('names a member picked from «@» and sends the mention with the words', async () => {
    const onPost = vi.fn();
    render(<FeedPostComposer onPost={onPost} />);
    fireEvent.focus(box());
    const field = box();
    fireEvent.change(field, { target: { value: 'Thanks @Ma', selectionStart: 10, selectionEnd: 10 } });
    const option = await screen.findByRole('option', { name: /Maria Kosta/ });
    fireEvent.mouseDown(option);
    await waitFor(() => expect(box().value).toBe('Thanks @Maria Kosta '));
    fireEvent.change(box(), { target: { value: 'Thanks @Maria Kosta for the intro' } });
    fireEvent.click(screen.getByRole('button', { name: /^Post/ }));
    await waitFor(() => expect(onPost).toHaveBeenCalledWith('Thanks @[Maria Kosta](u-maria) for the intro', 'update'));
  });
});
