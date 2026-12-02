import type { ElementType } from 'react';
import { CfbGlyph, type CfbGlyphName } from '@/components/icons/CfbGlyph';
import { cn } from '@/lib/utils';

/**
 * A section's mark as a tinted round sticker: the well is the theme's own
 * soft tint (its pale step), the glyph prints in the theme's ink. Amber is
 * kept only where the section is what waits on the reader.
 */
export type StickerTint = 'primary' | 'warning';

export const STICKER_TINT: Record<StickerTint, string> = {
  primary: 'bg-primary-soft text-primary-accessible',
  warning: 'bg-status-warning-bg text-status-warning',
};

/** The header band's tint and the ink its left spine draws, one pair for every page. */
export const PAGE_BAND = 'page-band bg-primary-soft [--band-ink:var(--primary-accessible)]';

/** Reverse the mark, not the title text; the ink/card pair is contrast-tested. */
export const PAGE_BAND_GLYPH = 'bg-primary-accessible text-card';

export function SectionSticker({
  glyph,
  icon: Icon,
  tint = 'primary',
  className,
}: {
  glyph?: CfbGlyphName;
  icon?: ElementType;
  tint?: StickerTint;
  className?: string;
}) {
  return (
    <span
      data-keep-icon=""
      data-section-sticker=""
      aria-hidden="true"
      className={cn('flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-xl', STICKER_TINT[tint], className)}
    >
      {Icon ? <Icon className="icon-sm" /> : <CfbGlyph name={glyph ?? 'default'} className="icon-sm" />}
    </span>
  );
}
