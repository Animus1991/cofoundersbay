import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOME_ASK, slashCommands } from '@/lib/home-ask';
import { HomeAskHero, partOfDay } from './HomeAskHero';

const state = vi.hoisted(() => ({
  pathname: '/dashboard',
  push: vi.fn(),
  ask: vi.fn(),
  popup: true,
  counts: { messages: 0, intros: 0, notifications: 0 },
}));

vi.mock('next/navigation', () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ push: state.push }),
}));
vi.mock('@/contexts/PopupChatContext', () => ({
  usePopupChatOptional: () => (state.popup ? { ask: state.ask } : null),
}));
vi.mock('@/hooks/useUnreadCounts', () => ({ useUnreadCounts: () => state.counts }));
vi.mock('@/components/common/BilingualText', () => ({ BilingualText: ({ en }: { en: string }) => <span>{en}</span> }));
vi.mock('@/components/icons/CfbGlyph', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/icons/CfbGlyph')>()),
  CfbGlyph: () => <span aria-hidden="true" />,
}));

/** Radix menus go through Popper and pointer capture, which jsdom lacks (see UserMenu.test). */
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
});

beforeEach(() => {
  state.pathname = '/dashboard';
  state.popup = true;
  state.counts = { messages: 0, intros: 0, notifications: 0 };
  state.push.mockReset();
  state.ask.mockReset();
  localStorage.clear();
});
afterEach(() => cleanup());

const box = () => screen.getByRole('textbox');
const openMenu = (name: RegExp) => {
  const trigger = screen.getByRole('button', { name });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  return screen.getByRole('menu');
};

describe('HomeAskHero', () => {
  it('greets by name over one question box', () => {
    render(<HomeAskHero role="founder" name="Alex" lead={{ en: 'Here is your week.', el: 'Η εβδομάδα σας.' }} />);
    // One quiet line, as the homes had it: not a heading competing with the page title.
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.getByText(/, Alex\. Here is your week\.$/)).toBeTruthy();
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
  });

  it('keeps Send off until there is a question, then Enter sends it to the assistant', () => {
    render(<HomeAskHero role="founder" name="Alex" />);
    const send = screen.getByRole('button', { name: /^Send/ }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(box(), { target: { value: '  Who should I talk to first?  ' } });
    expect(send.disabled).toBe(false);
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(state.ask).toHaveBeenCalledWith('Who should I talk to first?');
    expect((box() as HTMLTextAreaElement).value).toBe('');
  });

  it('starts a new line on Shift+Enter and waits while an input method is composing', () => {
    render(<HomeAskHero role="founder" name="Alex" />);
    fireEvent.change(box(), { target: { value: 'Two lines' } });
    fireEvent.keyDown(box(), { key: 'Enter', shiftKey: true });
    fireEvent.keyDown(box(), { key: 'Enter', isComposing: true });
    expect(state.ask).not.toHaveBeenCalled();
  });

  it('says the chosen scope in the question', () => {
    render(<HomeAskHero role="founder" name="Alex" />);
    const menu = openMenu(/^About: Everything/);
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Matches' }));
    fireEvent.change(box(), { target: { value: 'Who replied?' } });
    fireEvent.submit(box().closest('form')!);
    expect(state.ask).toHaveBeenCalledWith('About my matches: Who replied?');
  });

  it('sends a chip’s question, and a chip menu’s item', () => {
    render(<HomeAskHero role="founder" name="Alex" />);
    const mentor = HOME_ASK.founder.actions.find((a) => a.id === 'mentor')!;
    fireEvent.click(screen.getByRole('button', { name: mentor.en }));
    expect(state.ask).toHaveBeenLastCalledWith(mentor.prompt!.en);

    const cofounder = HOME_ASK.founder.actions.find((a) => a.id === 'cofounder')!;
    const menu = openMenu(new RegExp(cofounder.en));
    const item = cofounder.items![1];
    fireEvent.click(within(menu).getByRole('menuitem', { name: item.en }));
    expect(state.ask).toHaveBeenLastCalledWith(item.prompt!.en);
  });

  it('lists the starting points after a slash and runs the chosen one', () => {
    render(<HomeAskHero role="founder" name="Alex" />);
    fireEvent.change(box(), { target: { value: '/mentor' } });
    const options = within(screen.getByRole('listbox')).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['Find a mentor']);
    fireEvent.keyDown(box(), { key: 'Enter' });
    const mentor = HOME_ASK.founder.actions.find((a) => a.id === 'mentor')!;
    expect(state.ask).toHaveBeenCalledWith(mentor.prompt!.en);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('moves through the commands with the arrows and clears on Escape', () => {
    render(<HomeAskHero role="founder" name="Alex" />);
    fireEvent.change(box(), { target: { value: '/' } });
    const first = screen.getAllByRole('option')[0];
    expect(first.getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(box(), { key: 'ArrowDown' });
    expect(screen.getAllByRole('option')[1].getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(box(), { key: 'ArrowUp' });
    fireEvent.keyDown(box(), { key: 'ArrowUp' });
    const options = screen.getAllByRole('option');
    expect(options[options.length - 1].getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(box(), { key: 'Escape' });
    expect((box() as HTMLTextAreaElement).value).toBe('');
    expect(state.ask).not.toHaveBeenCalled();
  });

  it('finds a command in Greek without the accents', () => {
    const found = slashCommands(HOME_ASK.founder.actions, '/μεντορα');
    expect(found?.map((a) => a.id)).toEqual(['mentor']);
    expect(slashCommands(HOME_ASK.founder.actions, 'no slash')).toBeNull();
    // A menu's items are commands of their own; the menu itself is not.
    const all = slashCommands(HOME_ASK.founder.actions, '/')!.map((a) => a.id);
    expect(all).toContain('tech');
    expect(all).not.toContain('cofounder');
  });

  it('leads with what is waiting, with its count, and asks the assistant to deal with it', () => {
    state.counts = { messages: 3, intros: 2, notifications: 0 };
    render(<HomeAskHero role="founder" name="Alex" />);
    const intros = screen.getByRole('button', { name: /^Intro requests/ });
    expect(intros.textContent).toContain('2');
    expect(screen.getByRole('button', { name: /^Unread messages/ }).textContent).toContain('3');
    expect(screen.queryByRole('button', { name: /^Notifications/ })).toBeNull();
    fireEvent.click(intros);
    expect(state.ask).toHaveBeenCalledWith('Which intro requests are waiting for me, and how should I answer each one?');
  });

  it('shows nothing extra when nothing waits', () => {
    render(<HomeAskHero role="mentor" name="Alex" />);
    expect(document.querySelector('[data-home-now]')).toBeNull();
  });

  it('opens the assistant page when there is no chat window to ask', () => {
    state.popup = false;
    render(<HomeAskHero role="investor" name="Irini" />);
    fireEvent.change(box(), { target: { value: 'Which founders replied?' } });
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(state.push).toHaveBeenCalledWith(`/ai?q=${encodeURIComponent('Which founders replied?')}`);
  });

  it('says good evening after midnight and good morning from five', () => {
    expect(partOfDay(0).en).toBe('Good evening');
    expect(partOfDay(4).en).toBe('Good evening');
    expect(partOfDay(5).en).toBe('Good morning');
    expect(partOfDay(12).en).toBe('Good afternoon');
    expect(partOfDay(17).en).toBe('Good evening');
  });

  it('gives every role a box, scopes and at least three starting points', () => {
    for (const role of Object.keys(HOME_ASK) as Array<keyof typeof HOME_ASK>) {
      const { scopes, actions } = HOME_ASK[role];
      expect(scopes[0]?.id).toBe('all');
      expect(actions.length).toBeGreaterThanOrEqual(3);
      for (const action of actions) {
        // Every chip either asks, opens a page, or opens a menu of those.
        expect(Boolean(action.prompt || action.href || action.items?.length)).toBe(true);
        for (const item of action.items ?? []) expect(Boolean(item.prompt || item.href)).toBe(true);
      }
    }
  });
});

describe('HomeAskHero hero card (docs §131.2, §133.4)', () => {
  it('keeps the same box and submit inside the brand card, with three intents and no figure (docs §145)', () => {
    render(<HomeAskHero role="founder" name="Alex" hero purposeEn="One line." />);
    expect(document.querySelector('[data-hero-figure]')).toBeNull();
    expect(screen.getByText(/, Alex\.$/)).toBeTruthy();
    expect(screen.getByText('One line.')).toBeTruthy();
    const intents = screen.getByRole('group', { name: /Starting points/ });
    // Three intent chips; the scope picker stands beside the field (§142).
    expect(within(intents).getAllByRole('button')).toHaveLength(3);
    expect(within(intents).queryByTestId('home-ask-scope')).toBeNull();
    expect(screen.getByTestId('home-ask-form').parentElement!.parentElement!.querySelector('[data-testid="home-ask-scope"]')).toBeTruthy();
    fireEvent.change(box(), { target: { value: 'Who should I talk to first?' } });
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(state.ask).toHaveBeenCalledWith('Who should I talk to first?');
  });

  it('sizes the greeting as the page heading and keeps the field one row', () => {
    render(<HomeAskHero role="founder" hero purposeEn="One line." />);
    expect(screen.getByTestId('home-greeting').className).toContain('sm:text-3xl');
    const form = screen.getByTestId('home-ask-form');
    // Scope left the field; only dictation and send sit in the single row.
    expect(within(form).queryByTestId('home-ask-scope')).toBeNull();
    expect(within(form).getByTestId('home-ask-submit')).toBeTruthy();
  });

  it.each(['cofounder', 'raise'] as const)('opens a menu for the hero chip %s without losing the typed draft', (id) => {
    render(<HomeAskHero role="founder" hero />);
    fireEvent.change(box(), { target: { value: 'Keep my draft' } });
    const action = HOME_ASK.founder.actions.find((a) => a.id === id)!;
    const menu = openMenu(new RegExp(action.en));
    expect(within(menu).getAllByRole('menuitem')).toHaveLength(action.items!.length);
    fireEvent.click(within(menu).getAllByRole('menuitem')[0]);
    expect(state.ask).toHaveBeenCalledWith(action.items![0].prompt!.en);
    expect((box() as HTMLTextAreaElement).value).toBe('Keep my draft');
  });

  it('offers the corner slot for the header tools and draws no role well (docs §145)', () => {
    const { container } = render(<HomeAskHero role="founder" hero />);
    expect(container.querySelector('[data-hero-actions]')).toBeTruthy();
    expect(container.querySelector('[data-hero-figure]')).toBeNull();
  });
});

describe('HomeAskHero band (docs §135 A4)', () => {
  it('names the page in the overline, greets, and keeps the box and tools slot', () => {
    state.pathname = '/dashboard/founder';
    const { container } = render(<HomeAskHero role="founder" name="Alex" band lead={{ en: 'Your week.', el: 'Η εβδομάδα σας.' }} />);
    const band = container.querySelector('[data-band]')!;
    expect(band).toBeTruthy();
    expect(band.className).toContain('bg-primary-soft');
    // The overline repeats the page's title, aria-hidden under the sr-only h1.
    const overline = band.querySelector('[aria-hidden="true"]')!;
    expect(overline.textContent).toContain('Founder dashboard');
    expect(screen.getByTestId('home-greeting').className).toContain('text-xl');
    expect(screen.getByTestId('home-band-lead').textContent).toContain('Your week.');
    expect(container.querySelector('[data-hero-actions]')).toBeTruthy();
  });

  it('keeps the scope picker as the quiet control at the pill’s right and sends', () => {
    render(<HomeAskHero role="mentor" name="Alex" band />);
    const form = screen.getByTestId('home-ask-form');
    expect(within(form).getByTestId('home-ask-scope')).toBeTruthy();
    expect(within(form).getByTestId('home-ask-submit')).toBeTruthy();
    // No intent chips in the band — the shortcuts live in the rail.
    expect(screen.queryByRole('group', { name: /Starting points/ })).toBeNull();
    fireEvent.change(box(), { target: { value: 'Who replied?' } });
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(state.ask).toHaveBeenCalledWith('Who replied?');
  });

  it('draws no role well, as the hero does not (docs §147)', () => {
    const { container } = render(<HomeAskHero role="mentor" band />);
    expect(container.querySelector('[data-hero-figure]')).toBeNull();
  });

  it('shows the scope as its glyph on a phone, so the placeholder keeps its room (docs §147)', () => {
    render(<HomeAskHero role="founder" band />);
    const scope = screen.getByTestId('home-ask-scope');
    expect(scope.querySelector('[data-keep-icon]')!.className).toContain('sm:hidden');
    expect(scope.querySelector('.max-sm\\:sr-only')).toBeTruthy();
  });
});
