import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** Home's type scale (docs §182): the greeting, then titles, body, secondary. */
describe('/home type scale', () => {
  const css = readFileSync('src/app/globals.css', 'utf8');
  it('defines three steps on a phone and on a desktop, each an existing size', () => {
    expect(css).toMatch(/\[data-home-page\] \{\s*--home-title: 13\.582px;\s*--home-body: 12\.663px;\s*--home-small: 12\.663px;/);
    expect(css).toMatch(/--home-title: 14\.6501px;\s*--home-body: 13\.8558px;\s*--home-small: 12\.8661px;/);
  });
  it('scopes the scale to the first page', () => {
    expect(readFileSync('src/app/home/page.tsx', 'utf8')).toMatch(/data-home-page=""/);
  });
  it('gives every avatar on the wall the people card’s size', () => {
    expect(readFileSync('src/components/home/HomeFeedSection.tsx', 'utf8')).toMatch(/<Avatar className=\{cn\('h-10 w-10 shrink-0'/);
  });
});
