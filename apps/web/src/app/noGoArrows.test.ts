import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('no go-arrows after a link’s words (docs §177)', () => {
  it('hides → and › inside a link that has words, everywhere in the page', () => {
    const css = readFileSync('src/app/globals.css', 'utf8');
    expect(css).toMatch(/#main-content :is\(a, \[role='link'\]\):not\(\[aria-label\]\) :is\(svg\.lucide-arrow-right, svg\.lucide-chevron-right, svg\.lucide-arrow-up-right, svg\.lucide-move-right\):not\(\[data-section-arrow\] \*\) \{\s*display: none !important;/);
  });
});
