import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * A line is drawn only where it is the one thing that tells two things apart
 * (docs §172). The owner asked for the frames without a job to go, on every
 * page: a photo is not framed, a filled thing is not also edged, the page's
 * tools are drawn alike, a choice is shown by its tint (or its radio) and not
 * by a frame around every option, a toggle is a track, and a sentence is not
 * boxed like a card. Cards, fields, outlined buttons and status boxes keep
 * their edge: there the line is the shape.
 */
const read = (path: string) => readFileSync(path, 'utf8');

describe('quiet frames', () => {
  it('does not frame a photo', () => {
    const src = read('src/components/ui/avatar.tsx');
    expect(src).toMatch(/'relative flex h-10 w-10 shrink-0 overflow-hidden rounded-full',/);
  });

  it('draws the pin, the help and the account like the bell beside them', () => {
    expect(read('src/components/layout/PinPageButton.tsx')).not.toMatch(/rounded-full border |border-border bg-background/);
    expect(read('src/components/common/HelpCallout.tsx')).not.toMatch(/border-primary\/15/);
    expect(read('src/components/layout/UserMenu.tsx')).not.toMatch(/rounded-xl border border-border/);
    expect(read('src/components/layout/AppShell.tsx')).not.toMatch(/rounded-full border border-border bg-background text-muted-foreground/);
  });

  it('shows a choice by its tint, not by a frame around every option', () => {
    expect(read('src/components/common/LanguageSwitcher.tsx')).not.toMatch(/border-border bg-card text-muted-foreground/);
    const settings = read('src/app/settings/page.tsx');
    expect(settings).not.toMatch(/'border-border bg-card[^']*hover:border-primary\/50'/);
    expect(settings).not.toMatch(/'border-border hover:border-primary\/40'/);
    for (const path of ['src/components/settings/OpenToCard.tsx', 'src/components/intros/AskIntroDialog.tsx']) {
      expect(read(path), path).not.toMatch(/has-\[:checked\]:border-primary/);
    }
    // The match quality filter reads like the tabs: the chosen one filled.
    expect(read('src/app/matches/page.tsx')).not.toMatch(/'border-border text-muted-foreground'\)/);
  });

  it('does not draw a score twice: no stripe beside the score ring', () => {
    expect(read('src/components/common/PersonCard.tsx')).not.toMatch(/absolute inset-y-0 left-0 w-0\.5/);
  });

  it('draws an icon-only outline button without a ring', () => {
    expect(read('src/components/ui/button.tsx')).toMatch(/\{ variant: 'outline', size: 'icon', class: 'border-transparent hover:border-transparent' \}/);
  });

  it('draws a two- or three-way toggle as a track, like the tabs', () => {
    for (const path of ['src/app/events/page.tsx', 'src/app/notifications/page.tsx', 'src/app/shortlist/page.tsx']) {
      expect(read(path), path).not.toMatch(/rounded-lg border border-border p-[01]/);
    }
    expect(read('src/app/messages/page.tsx')).not.toMatch(/ring-1 ring-border\/40/);
  });

  it('does not edge what is already filled', () => {
    expect(read('src/components/messaging/ChatWindow.tsx')).not.toMatch(/rounded-bl-sm border border-border/);
    expect(read('src/components/common/PhotoChip.tsx')).not.toMatch(/border-border\/70/);
    expect(read('src/app/discover/page.tsx')).not.toMatch(/rounded-md border border-border bg-muted/);
    expect(read('src/app/settings/page.tsx')).not.toMatch(/border-destructive\/20 bg-destructive\/5/);
  });

  it('does not box an analytics conclusion like a card', () => {
    for (const area of ['admin', 'investor', 'org', 'provider', 'tenant']) {
      const src = read(`src/app/${area}/analytics/page.tsx`);
      const line = src.split('\n').find((l) => l.includes('data-analytics-conclusion'));
      expect(line, area).toBeDefined();
      expect(line, area).not.toMatch(/\bborder\b/);
    }
  });

  it('keeps one frame when a card of people sits inside a card', () => {
    const css = read('src/app/globals.css');
    const at = css.indexOf('#main-content [data-rail="bare"] div[data-surface="card"] {');
    expect(at).toBeGreaterThan(-1);
    expect(css.slice(at, at + 160)).toMatch(/border-color: transparent;/);
  });
});
