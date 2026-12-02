import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** Home's type scale (docs §182): the greeting, then titles, body, secondary. */
describe('/home type scale', () => {
  const css = readFileSync('src/app/globals.css', 'utf8');
  it('defines three steps on a phone and on a desktop, each an existing size', () => {
    expect(css).toMatch(/:root \{\s*--type-figure: 13\.582px;\s*--type-title: 13\.582px;\s*--type-body: 12\.663px;\s*--type-small: 12\.663px;/);
    expect(css).toMatch(/--type-figure: 16\.765px;\s*--type-title: 14\.6501px;\s*--type-body: 13\.8558px;\s*--type-small: 12\.8661px;/);
    // Every page and its dialogs (docs §183), not only /home.
    expect(css).toMatch(/:is\(#main-content, \[role='dialog'\], \[role='alertdialog'\]\) :is\(\s*\.card-title,/);
  });
  it('scopes the scale to the first page', () => {
    expect(readFileSync('src/app/home/page.tsx', 'utf8')).toMatch(/data-home-page=""/);
  });
  it('gives every avatar on the wall the people card’s size', () => {
    expect(readFileSync('src/components/home/HomeFeedSection.tsx', 'utf8')).toMatch(/<Avatar className=\{cn\('h-10 w-10 shrink-0'/);
  });
});

describe('/home heights (docs §186)', () => {
  it('gives the hero’s question field the composer’s 41px, its text centred', () => {
    expect(readFileSync('src/components/dashboard/HomeAskHero.tsx', 'utf8')).toMatch(/relative flex h-\[41px\] items-center/);
    expect(readFileSync('src/app/globals.css', 'utf8')).toMatch(/\[data-testid='home-ask-input'\] \{[^}]*line-height: 29px !important;/);
  });
  it('sizes an event’s date like a face beside it', () => {
    expect(readFileSync('src/components/home/HomeEventList.tsx', 'utf8')).toMatch(/<DateBadge date=\{start\} inline size="xs" \/>/);
    expect(readFileSync('src/components/common/DateBadge.tsx', 'utf8')).toMatch(/size === 'xs' \? 'h-10 w-10/);
  });
  it('keeps every section icon at 26px, on a phone too', () => {
    expect(readFileSync('src/components/dashboard/SectionSticker.tsx', 'utf8')).toMatch(/h-\[26px\] w-\[26px\]/);
  });
  it('gives every control on Home 29px on a phone', () => {
    expect(readFileSync('src/app/globals.css', 'utf8')).toMatch(/\[data-home-page\] :is\(button, a\[class~='inline-flex'\]\[class~='rounded-full'\]\)[^{]*\{\s*min-height: 29px !important;/);
  });
});
