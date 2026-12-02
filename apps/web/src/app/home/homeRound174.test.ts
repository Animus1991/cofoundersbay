import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * The owner's two decisions on /home (docs §174) and the calmer page around
 * them: things waiting, each once; a wall card's action is the word alone;
 * its time sits in its "why" line; the suggestion is one band; the composer
 * a slim bar; the brand card has depth in light themes only.
 */
const read = (path: string) => readFileSync(path, 'utf8');

describe('/home (docs §174)', () => {
  const wall = read('src/components/home/HomeFeedSection.tsx');
  const card = wall.slice(wall.indexOf('function FeedCard'), wall.indexOf('const TABS'));
  const action = wall.slice(wall.indexOf('function FeedAction'), wall.indexOf('function FeedNote'));

  it('counts things waiting, each once, in the title', () => {
    const page = read('src/app/home/page.tsx');
    expect(page).toMatch(/const waitingThings = waitingTotal\(waitingRows, unreadNotes\.data\?\.notifications\)/);
    expect(page).toMatch(/`Σας περιμένουν \$\{waitingThings\} πράγματα`/);
  });

  it('says a wall card’s action with the word alone, no arrow', () => {
    expect(wall).not.toMatch(/ArrowRight/);
    expect(action).toMatch(/data-feed-action=""/);
  });

  it('puts the time in the card’s "why" line, and only the action in its corner', () => {
    const meta = card.slice(card.indexOf('meta={('), card.indexOf('asideStays'));
    expect(meta).toMatch(/RelativeTime/);
    const aside = card.slice(card.indexOf('aside={'), card.indexOf('</CardContent>'));
    expect(aside.length).toBeGreaterThan(0);
    expect(aside).not.toMatch(/RelativeTime/);
  });

  it('answers the pointer like the cards on /feed', () => {
    expect(card).toMatch(/<Card className="card-interactive /);
  });

  it('lays the assistant’s suggestion out as one band where the column is wide', () => {
    expect(read('src/components/home/HomeAssistantSuggestion.tsx')).toMatch(/md:flex-row md:items-center/);
  });

  it('gives the brand card depth in light themes only', () => {
    const css = read('src/app/globals.css');
    expect(css).toMatch(/html:not\(\.dark\) #main-content \[data-hero\] \{\s*background-image: linear-gradient/);
  });
});

describe('/home layout (docs §184)', () => {
  const page = readFileSync('src/app/home/page.tsx', 'utf8');
  it('keeps the reader’s column at 340px or more, two to one beside the wall', () => {
    expect(page).toMatch(/xl:grid-cols-\[minmax\(0,2fr\)_minmax\(340px,1fr\)\]/);
  });
  it('spans the same width as every other page (docs §187)', () => {
    const grid = page.slice(page.indexOf('data-home-page') - 200, page.indexOf('data-home-page'));
    expect(grid).not.toMatch(/max-w-\[/);
  });
});
