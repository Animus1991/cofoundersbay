import { describe, expect, it } from 'vitest';
import { deriveTitleSticker } from './title-sticker';

/** The route-derived title sticker (docs §135 A1): the route's glyph first, then the owning nav entry's icon. The tint is always the theme's soft wash, so a sticker never carries one. */
describe('deriveTitleSticker', () => {
  it('returns a glyph or an icon and no tint where one exists', () => {
    const sticker = deriveTitleSticker('/messages');
    expect(sticker).toBeTruthy();
    expect(sticker?.glyph ?? sticker?.icon).toBeTruthy();
    expect(sticker).not.toHaveProperty('tint');
  });

  it('derives one for member sections from the nav entry', () => {
    const sticker = deriveTitleSticker('/dashboard/founder');
    expect(sticker).toBeTruthy();
  });

  it('returns undefined where neither a glyph nor a nav entry owns the path', () => {
    expect(deriveTitleSticker('/no-such-page-xyz')).toBeUndefined();
  });
});
