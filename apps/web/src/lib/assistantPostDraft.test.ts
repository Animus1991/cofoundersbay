import { beforeEach, describe, expect, it } from 'vitest';
import { executeAction } from '@/lib/action-registry';
import { planCopilotTools } from '@/lib/copilot-planner';
import { runCopilotTurn } from '@/lib/copilot-engine';
import { FORM_DRAFT_ROUTES, takeFormDraft } from '@/lib/form-draft';

/**
 * The assistant writes a post into the composer on Home and stops there
 * (docs §173): the member reads it and presses Post.
 */
beforeEach(() => {
  window.sessionStorage.clear();
});

describe('draft_post', () => {
  it('fills the composer on Home with the words and the kind, and only those', async () => {
    expect(FORM_DRAFT_ROUTES.post).toBe('/home');
    const done = await executeAction('draft_post', { content: '  We signed our first pilot.  ', type: 'milestone', title: 'ignored' });
    expect(done).toEqual({ ok: true, href: '/home' });
    expect(takeFormDraft('post')).toEqual({ content: 'We signed our first pilot.', type: 'milestone' });
  });

  it('refuses a post with no words rather than opening an empty composer', async () => {
    const done = await executeAction('draft_post', { type: 'question' });
    expect(done.ok).toBe(false);
    expect(takeFormDraft('post')).toBeNull();
  });

  it('reads nothing for the words inside the post: they are its content', () => {
    const plan = planCopilotTools('Γράψε μια ανάρτηση για ορόσημο «Υπογράψαμε τον πρώτο μας πιλοτικό πελάτη αυτή την εβδομάδα.»');
    expect(plan).toEqual([{ name: 'draft_post', args: { content: 'Υπογράψαμε τον πρώτο μας πιλοτικό πελάτη αυτή την εβδομάδα.', type: 'milestone' } }]);
    expect(planCopilotTools('Write a post “We signed our first pilot customer this week.”').map((tool) => tool.name)).toEqual(['draft_post']);
  });

  it('leaves a post with no words in quotes to the model', () => {
    expect(planCopilotTools('Write a post about our pilot').map((tool) => tool.name)).not.toContain('draft_post');
  });

  it('names the card by the post’s first words', async () => {
    const words = 'Υπογράψαμε τον πρώτο μας πιλοτικό πελάτη αυτή την εβδομάδα. Ευχαριστούμε όσους μας άνοιξαν πόρτες.';
    const turn = await runCopilotTurn(`Γράψε μια ανάρτηση «${words}»`, undefined, { tools: [{ name: 'draft_post', args: { content: words } }] });
    const card = turn.actions.find((action) => action.tool === 'draft_post');
    expect(card?.title).toMatch(/Υπογράψαμε τον πρώτο μας πιλοτικό/);
    expect(card?.title).toMatch(/…$/);
  });
});
