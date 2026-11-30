import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Progress bars take the theme's ink (owner, 2026-11-24): the indicator is
 * `bg-primary-accessible` in every theme. The per-theme repaint rules and
 * the --meter-* palette that borrowed the other themes' accents are gone —
 * a bar is no longer a status colour, so no rule may repaint one.
 *
 * The bars that do encode a status (readiness tiers, severity, password
 * strength, funnel stages) fill with the status' fg tone. The pale `-mark`
 * measured ~1.8:1 on the track — it is for dots, ticks and legend keys.
 */

const CSS = readFileSync('src/app/globals.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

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

describe('progress bars take the theme ink', () => {
  it('has no rule repainting a progressbar fill', () => {
    for (const match of CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selectors = match[1];
      const body = match[2];
      expect(
        !(selectors.includes("role='progressbar'") || selectors.includes('role="progressbar"')) || !body.includes('background-color'),
        `selector still repaints a progressbar: ${selectors.trim()}`,
      ).toBe(true);
    }
  });

  it('has no --meter-* tokens left', () => {
    expect(CSS).not.toMatch(/--meter-/);
  });

  it('draws the indicator in the theme ink', () => {
    const progress = readFileSync('src/components/ui/progress.tsx', 'utf8');
    expect(progress).toContain('bg-primary-accessible');
    expect(progress).not.toContain('bg-foreground/25');
  });

  it('has no data-meter attributes left in the app', () => {
    for (const file of tsxFiles('src')) {
      expect(readFileSync(file, 'utf8'), `${file} still carries data-meter`).not.toMatch(/data-meter/);
    }
  });

  it('keeps status fills on the fg tone; -mark is for dots and ticks', () => {
    for (const file of tsxFiles('src')) {
      const src = readFileSync(file, 'utf8');
      src.split('\n').forEach((line, i) => {
        if (!/bg-status-[a-z]+-mark/.test(line)) return;
        const where = `${file}:${i + 1}`;
        expect(line, where).not.toMatch(/\[&>div\]:bg-status-[a-z]+-mark/);
        expect(line, where).not.toMatch(/\bbar\s*:\s*'bg-status-[a-z]+-mark/);
        expect(line, where).not.toMatch(/\b(?:bar|color)\s*=\s*[^;\n]*'bg-status-[a-z]+-mark/);
        expect(line, where).not.toMatch(/style=\{\{ ?width/);
      });
    }
  });
});
