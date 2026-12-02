import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** Reading pages held to 1440px, centred, header with the page (docs §185). */
describe('reading width', () => {
  it('lets AppShell hold a reading page to 1440px', () => {
    expect(readFileSync('src/components/layout/AppShell.tsx', 'utf8')).toMatch(/readingWidth && 'mx-auto max-w-\[1440px\]'/);
  });
  it('is used by the Feed, the profile pages and the need card', () => {
    for (const path of ['src/app/feed/page.tsx', 'src/app/profile/page.tsx', 'src/app/profiles/[userId]/ProfileContent.tsx', 'src/app/commitments/[id]/page.tsx']) {
      const src = readFileSync(path, 'utf8');
      const shells = src.match(/<AppShell[\s>]/g)?.length ?? 0;
      expect(src.match(/<AppShell readingWidth/g)?.length ?? 0, path).toBe(shells);
    }
  });
});
