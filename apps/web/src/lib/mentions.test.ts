import { describe, expect, it } from 'vitest';
import { activeMention, plainMentions, toDisplay, toStored } from './mentions';

describe('naming members (docs §190)', () => {
  it('shows a stored mention as a name, and stores a picked name as a mention', () => {
    const stored = 'Thanks @[Maria Kosta](u-1) and @[Nikos](u-2)!';
    expect(plainMentions(stored)).toBe('Thanks @Maria Kosta and @Nikos!');
    const shown = toDisplay(stored);
    expect(shown).toEqual({ text: 'Thanks @Maria Kosta and @Nikos!', mentions: [{ id: 'u-1', name: 'Maria Kosta' }, { id: 'u-2', name: 'Nikos' }] });
    expect(toStored(shown.text, shown.mentions)).toBe(stored);
  });

  it('leaves a name the writer changed as plain text, and never names a longer one', () => {
    expect(toStored('Thanks @Maria K. for this', [{ id: 'u-1', name: 'Maria Kosta' }])).toBe('Thanks @Maria K. for this');
    expect(toStored('@Nikos and @Nikoss', [{ id: 'u-2', name: 'Nikos' }])).toBe('@[Nikos](u-2) and @Nikoss');
  });

  it('finds the «@» the caret is in, in Greek or Latin', () => {
    expect(activeMention('Γεια @Μαρ', 9)).toEqual({ start: 5, query: 'Μαρ' });
    expect(activeMention('mail me at a@b', 14)).toBeNull();
    expect(activeMention('@', 1)).toBeNull();
  });
});
