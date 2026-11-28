import type { ElementType } from 'react';
import { CfbGlyph, type CfbGlyphName } from '@/components/icons/CfbGlyph';
import { cn } from '@/lib/utils';

/**
 * A section's mark as a tinted round sticker (owner, 2026-11-23): the wash
 * names the section's kind — what waits is amber, people are the accent,
 * finished steps are green, the world around you is the brand tint. The
 * same well replaces the bare glyph on a "waiting on you" row.
 */
export type StickerTint = 'accent' | 'success' | 'warning' | 'info' | 'neutral' | 'primary';

export const STICKER_TINT: Record<StickerTint, string> = {
  accent: 'bg-status-accent-bg text-status-accent',
  success: 'bg-status-success-bg text-status-success',
  warning: 'bg-status-warning-bg text-status-warning',
  info: 'bg-status-info-bg text-status-info',
  neutral: 'bg-status-neutral-bg text-status-neutral',
  primary: 'bg-primary/10 text-primary-accessible',
};

/** The wash and the print ink travel together on the page, its skeleton and its role overview. */
export const STICKER_BAND_BG: Record<StickerTint, string> = {
  accent: 'page-band bg-status-accent-bg [--band-ink:var(--status-accent-fg)]',
  success: 'page-band bg-status-success-bg [--band-ink:var(--status-success-fg)]',
  warning: 'page-band bg-status-warning-bg [--band-ink:var(--status-warning-fg)]',
  info: 'page-band bg-status-info-bg [--band-ink:var(--status-info-fg)]',
  neutral: 'page-band bg-muted [--band-ink:var(--status-neutral-fg)]',
  primary: 'page-band bg-primary/10 [--band-ink:var(--primary-accessible)]',
};

/** Reverse the mark, not the title text; these same ink/card pairs are contrast-tested. */
export const STICKER_BAND_GLYPH: Record<StickerTint, string> = {
  accent: 'bg-status-accent text-card',
  success: 'bg-status-success text-card',
  warning: 'bg-status-warning text-card',
  info: 'bg-status-info text-card',
  neutral: 'bg-status-neutral text-card',
  primary: 'bg-primary-accessible text-card',
};

/** The row kind its glyph already names: a pact waits, a milestone is a step. */
const GLYPH_TINT: Partial<Record<CfbGlyphName, StickerTint>> = {
  pact: 'warning',
  calendar: 'warning',
  bell: 'neutral',
  update: 'info',
  chart: 'info',
  spark: 'info',
  flag: 'success',
  wallet: 'success',
  captable: 'success',
  growth: 'success',
  perk: 'success',
  messages: 'accent',
  intro: 'accent',
  people: 'accent',
  matches: 'accent',
  mentor: 'accent',
  profile: 'accent',
  community: 'accent',
  discover: 'accent',
  feed: 'primary',
  scout: 'primary',
};

export function glyphStickerTint(glyph: CfbGlyphName): StickerTint {
  return GLYPH_TINT[glyph] ?? 'primary';
}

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
      className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-xl', STICKER_TINT[tint], className)}
    >
      {Icon ? <Icon className="icon-sm" /> : <CfbGlyph name={glyph ?? 'default'} className="icon-sm" />}
    </span>
  );
}
