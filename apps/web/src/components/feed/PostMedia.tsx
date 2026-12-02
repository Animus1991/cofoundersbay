'use client';

import { useState } from 'react';
import { Link2 } from 'lucide-react';
import type { FeedPost } from '@/lib/api';
import { useBilingualString } from '@/lib/i18n/LanguagePreferenceContext';
import { cn } from '@/lib/utils';

/** A link's site, as the reader knows it: `nextjs.org`, never the whole address. */
export function linkHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** Where a link goes, without its scheme: `nextjs.org/docs`. */
export function linkPlace(url: string): string {
  try {
    const u = new URL(url);
    const path = `${u.pathname}${u.search}`.replace(/\/$/, '');
    return `${u.hostname.replace(/^www\./, '')}${path}`;
  } catch {
    return url;
  }
}

/**
 * What a post carries besides its words (docs §188): its pictures where the
 * post is read — not a thumbnail beside it — and a web link as one quiet
 * line, its title and its site, found by a soft fill and never a frame
 * (§172). A picture that fails to load leaves no gap (§77). One picture reads
 * wide; two to four share a grid.
 *
 * The link opens in a new tab and sits above a card's own link
 * (`relative z-[2]`), so on Home it opens the page it names, not the post.
 */
export function PostMedia({ images, link, className }: { images?: readonly string[]; link?: FeedPost['link']; className?: string }) {
  const sayOne = useBilingualString();
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  const shown = (images ?? []).filter((src) => Boolean(src) && !failed.has(src)).slice(0, 4);
  if (shown.length === 0 && !link?.url) return null;
  // A title that only repeats the site says where the link goes instead,
  // on one line; a real title keeps the site under it.
  const host = link?.url ? linkHost(link.url) : '';
  const titled = Boolean(link?.title && link.title !== link.url && link.title !== host);
  const title = titled ? (link?.title as string) : link?.url ? linkPlace(link.url) : '';
  return (
    <div className={cn('space-y-2', className)} data-post-media="">
      {shown.length > 0 ? (
        <div className={cn('grid grid-cols-1 gap-1 overflow-hidden rounded-xl', shown.length > 1 && 'grid-cols-2')}>
          {shown.map((src, i) => (
            <img
              key={src}
              src={src}
              alt={sayOne(`Picture ${i + 1} of the post`, `Εικόνα ${i + 1} της ανάρτησης`)}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setFailed((before) => new Set(before).add(src))}
              className={cn(
                'w-full bg-muted object-cover',
                shown.length === 1 ? 'aspect-video max-h-80' : shown.length === 3 && i === 0 ? 'row-span-2 h-full' : 'aspect-[4/3]',
              )}
            />
          ))}
        </div>
      ) : null}
      {link?.url ? (
        <a
          href={link.url}
          target="_blank"
          rel="noopener noreferrer nofollow ugc"
          className="relative z-[2] flex items-center gap-3 rounded-xl bg-muted/60 px-3 py-2.5 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          data-post-link=""
        >
          {link.thumbnail ? (
            <img src={link.thumbnail} alt="" referrerPolicy="no-referrer" className="h-10 w-10 shrink-0 rounded-lg object-cover" />
          ) : (
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-background" data-keep-icon="">
              <Link2 className="icon-sm text-muted-foreground" aria-hidden="true" />
            </span>
          )}
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-foreground">{title}</span>
            {titled ? <span className="block truncate text-xs text-muted-foreground">{host}</span> : null}
          </span>
        </a>
      ) : null}
    </div>
  );
}
