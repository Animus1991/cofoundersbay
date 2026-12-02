import { describe, expect, it } from 'vitest';
import { feedReason } from './feed-reasons';

describe('feedReason', () => {
  it('translates the API’s fixed reasons', () => {
    expect(feedReason('Pinned')).toEqual({ en: 'Pinned', el: 'Καρφιτσωμένη' });
    expect(feedReason('From a connection')).toEqual({ en: 'From a connection', el: 'Από σύνδεσή σας' });
    expect(feedReason('From your network')).toEqual({ en: 'From a connection', el: 'Από σύνδεσή σας' });
    expect(feedReason('From someone you follow')).toEqual({ en: 'From someone you follow', el: 'Από μέλος που ακολουθείτε' });
    expect(feedReason('Popular this week')).toEqual({ en: 'Popular this week', el: 'Δημοφιλής αυτή την εβδομάδα' });
    expect(feedReason('Recent')).toEqual({ en: 'Recent', el: 'Πρόσφατη' });
  });

  it('keeps the tag in a Matches reason and names the role in Greek', () => {
    expect(feedReason('Matches #fundraising')).toEqual({ en: 'Matches #fundraising', el: 'Ταιριάζει με #fundraising' });
    const role = feedReason('From a angel investor');
    expect(role.en).toBe('From an angel investor');
    expect(role.el.startsWith('Από: ')).toBe(true);
    expect(feedReason('From a investor').en).toBe('From an investor');
    expect(feedReason('From an investor').en).toBe('From an investor');
    // A role the Greek map does not know falls back to its English words.
    expect(feedReason('From a quantum gardener').el).toBe('Από: quantum gardener');
  });

  it('answers an unknown reason as it arrived', () => {
    expect(feedReason('Something new')).toEqual({ en: 'Something new', el: 'Something new' });
  });
});
