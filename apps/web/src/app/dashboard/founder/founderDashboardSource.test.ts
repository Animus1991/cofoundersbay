import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * The founder dashboard reads each list once: the matches tile and the card
 * share the limit-50 recommendations read (never a second limit-5 fetch), the
 * rail's events are the shared home read, and no invented demo rows remain.
 */
const content = readFileSync('src/app/dashboard/founder/FounderDashboardContent.tsx', 'utf8');
const page = readFileSync('src/app/dashboard/founder/page.tsx', 'utf8');

describe('founder dashboard sources', () => {
  it('keeps one read per list and no invented rows', () => {
    expect(content).not.toContain('DEMO_EVENTS');
    expect(content).not.toContain('FUNDRAISING_SEED_LEADS');
    expect(content).not.toContain('getRecommendations({ limit: 5 })');
    expect(content).toContain("qk('fundraising')");
    expect(content).toContain('homeEventsQuery');
    expect(page).not.toContain("recommendations?limit=5'");
  });
});
