import { statusEl } from '@/components/common/StatusText';

/**
 * The API's "Why you're seeing this" reasons are English strings; the Greek
 * lives here, the way toast Greek lives in strings-toasts (docs §173). An
 * unknown reason renders as it arrived, in both languages.
 */
const FIXED: Record<string, { en: string; el: string }> = {
  Pinned: { en: 'Pinned', el: 'Καρφιτσωμένη' },
  'From a connection': { en: 'From a connection', el: 'Από σύνδεσή σας' },
  // What the API said before docs §173; keep old cached responses consistent.
  'From your network': { en: 'From a connection', el: 'Από σύνδεσή σας' },
  'From someone you follow': { en: 'From someone you follow', el: 'Από μέλος που ακολουθείτε' },
  'Popular this week': { en: 'Popular this week', el: 'Δημοφιλής αυτή την εβδομάδα' },
  'From an organisation': { en: 'From an organisation', el: 'Από φορέα' },
  Recent: { en: 'Recent', el: 'Πρόσφατη' },
};

export function feedReason(reason: string): { en: string; el: string } {
  const fixed = FIXED[reason];
  if (fixed) return fixed;
  if (reason.startsWith('Matches #')) {
    return { en: reason, el: `Ταιριάζει με #${reason.slice('Matches #'.length)}` };
  }
  const roleReason = reason.match(/^From an? (.+)$/);
  if (roleReason) {
    const role = roleReason[1];
    return {
      en: `From ${/^[aeiou]/i.test(role) ? 'an' : 'a'} ${role}`,
      el: `Από: ${statusEl(role.replace(/ /g, '_')) ?? role}`,
    };
  }
  return { en: reason, el: reason };
}
