import type { ElementType } from 'react';
import { specificGlyphForHref, type CfbGlyphName } from '@/components/icons/CfbGlyph';
import { navLinkForPath } from '@/components/layout/nav-modes';

export type TitleSticker = { glyph?: CfbGlyphName; icon?: ElementType };

/**
 * The title sticker a route derives when the page does not name one: the
 * route's own glyph first, else the icon of the nav entry that owns the
 * path. Neither → no sticker. Explicit `titleSticker` props always win;
 * `false` hides. The tint is always the theme's soft wash now (docs §135).
 */
export function deriveTitleSticker(pathname: string): TitleSticker | undefined {
  const glyph = specificGlyphForHref(pathname);
  if (glyph) return { glyph };
  const link = navLinkForPath(pathname);
  if (!link) return undefined;
  return { icon: link.icon };
}
