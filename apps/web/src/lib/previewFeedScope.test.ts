import { beforeEach, describe, expect, it } from 'vitest';
import { resetDemoUpdates } from './demo/updates-world';
import { resolvePreviewApi } from './preview-api';

type Feed = { posts?: Array<{ id: string; author: { id: string } }> };
const ids = (path: string) => ((resolvePreviewApi(path) as Feed).posts ?? []).map((p) => p.id);

describe('the demo feed’s My network scope (docs §173)', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    resetDemoUpdates();
  });

  it('keeps posts by an accepted connection and by people the reader follows', () => {
    // FEED_POSTS: post-1 by user-elena (followed), post-2 by user-marcus
    // (neither), post-3 by user-sarah (the one accepted connection).
    expect(ids('/api/feed/personalized?scope=following').sort()).toEqual(['post-1', 'post-3']);
  });

  it('leaves the unscoped read alone', () => {
    // The demo organisation's post leads the samples since §190 (the Organisations tab).
    expect(ids('/api/feed/personalized')).toEqual(['post-org-1', 'post-1', 'post-2', 'post-3']);
  });
});
