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
