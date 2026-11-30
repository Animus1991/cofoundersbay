import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STICKER_TINT } from './SectionSticker';

/**
 * One colour per theme (owner, 2026-11-24): section marks sit in the
 * theme's own soft tint — amber only where the section is what waits on
 * the reader. The status hues no longer name a section, so this scans the
 * sources to keep the contract: no tint but `primary`, and `warning` only
 * in the three waiting heads.
 */

const SRC = join(__dirname, '../..');

function* tsxFiles(dir: string): Generator<string> {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === 'node_modules' || entry.startsWith('.')) continue;
      yield* tsxFiles(full);
    } else if (entry.endsWith('.tsx')) {
      yield full;
    }
  }
}

const nonTestTsx = [...tsxFiles(SRC)].filter((f) => !f.endsWith('.test.tsx'));

describe('section marks take the theme tint', () => {
  it('gives the nav wells the theme soft tint and no status colours', () => {
    const sideNav = readFileSync(join(SRC, 'components/layout/SideNav.tsx'), 'utf8');
    expect(sideNav).not.toMatch(/bg-status-|text-status-/);
    expect(sideNav).toContain('bg-primary-soft text-primary-accessible');
  });

  it('keeps the sticker palette to the theme tint and the waiting amber', () => {
    expect(Object.keys(STICKER_TINT)).toEqual(['primary', 'warning']);
  });

  it('keeps the warning tint on exactly the three waiting heads', () => {
    const keepers = new Map<string, number>([
      ['app/home/page.tsx', 1],
      ['app/dashboard/provider/page.tsx', 1],
      ['app/dashboard/mentor/page.tsx', 1],
    ]);
    const seen = new Map<string, number>();
    for (const file of nonTestTsx) {
      const hits = readFileSync(file, 'utf8').match(/(?:tint|iconTint)="warning"/g) ?? [];
      if (hits.length) seen.set(relative(SRC, file).split('\\').join('/'), hits.length);
    }
    expect(seen).toEqual(keepers);
  });

  it('has no other kind tint left on a sticker or a section card', () => {
    for (const file of nonTestTsx) {
      const src = readFileSync(file, 'utf8');
      expect(src, `${file} still names a kind tint`).not.toMatch(/(?:tint|iconTint)="(accent|success|info|neutral)"/);
    }
  });

  it('has no tint left in a titleSticker literal', () => {
    for (const file of nonTestTsx) {
      const src = readFileSync(file, 'utf8');
      expect(src, `${file} still tints a titleSticker`).not.toMatch(/titleSticker=\{\{[^}]*tint/);
    }
  });
});
