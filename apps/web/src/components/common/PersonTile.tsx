'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { BilingualText } from '@/components/common/BilingualText';
import { CardMoreMenu, type CardMoreItem } from '@/components/common/CardMoreMenu';
import { PersonHovercard } from '@/components/common/PersonHovercard';
import { RoleBadge } from '@/components/common/RoleBadge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Card, CardContent } from '@/components/ui/card';
import { roleRing, roleTone } from '@/lib/role-tone';
import { headlineNamesRole } from '@/lib/role-family';
import { bilingualAria } from '@/lib/i18n/format';
import { cn, initialsOf } from '@/lib/utils';

/**
 * One person as a 200px portrait tile (docs §131.2, §134): the face leads,
 * the name and role badge sit under it, one line of why they are here, and
 * the one verb with the rest in the card's menu. The tile HomePeople drew,
 * shared so a role overview's people look the same as the home's.
 * `href` changes where the face and the name go (a match opens its match,
 * not the profile); without `userId` the name renders without a link or a
 * hovercard — the person may have no profile to open.
 */
export function PersonTile({ userId, name, avatarUrl, role, headline, reason, meta, action, more = [], href, className, wrapHeadline = false }: {
  userId?: string | null;
  name: string;
  avatarUrl?: string | null;
  role?: string | null;
  /** What they do, one line. */
  headline?: ReactNode;
  /** Why they are on this list, at most two lines. */
  reason?: { en: string; el: string } | null;
  /** Beside the role badge (a score, a state). */
  meta?: ReactNode;
  action: ReactNode;
  more?: CardMoreItem[];
  href?: string;
  className?: string;
  /** Two lines instead of one for the headline — HomePeople's rail asks for it (docs §143). */
  wrapHeadline?: boolean;
}) {
  const dest = href ?? (userId ? `/profiles/${userId}` : undefined);
  const face = (
    <Avatar className={cn('h-[4.5rem] w-[4.5rem]', roleRing(role))}>
      <AvatarImage src={avatarUrl || undefined} alt="" />
      <AvatarFallback className={cn('text-sm font-semibold', roleTone(role))}>{initialsOf(name)}</AvatarFallback>
    </Avatar>
  );
  const label = userId ? (
    <PersonHovercard userId={userId}>
      {dest ? (
        <Link href={dest} className="person-name transition-colors hover:text-primary-accessible">{name}</Link>
      ) : (
        <span className="person-name">{name}</span>
      )}
    </PersonHovercard>
  ) : (
    dest ? (
      <Link href={dest} className="person-name transition-colors hover:text-primary-accessible">{name}</Link>
    ) : (
      <span className="person-name">{name}</span>
    )
  );
  const roleShown = Boolean(role) && !headlineNamesRole(role, typeof headline === 'string' ? headline : null);
  return (
    <Card className={cn('flex w-[200px] shrink-0 snap-start flex-col overflow-hidden', className)}>
      <CardContent className="flex flex-1 flex-col gap-2 p-3">
        {dest ? (
          <Link href={dest} tabIndex={-1} aria-hidden="true" className="block self-center rounded-full">{face}</Link>
        ) : (
          <span className="block self-center">{face}</span>
        )}
        <div className="min-w-0 space-y-1 text-center">
          {/* A name wraps rather than losing its end: at 200px "Elena
              Papadopoulos" read «Elena Papadopou…» (docs §147). */}
          <p className="line-clamp-2 break-words">{label}</p>
          {/* Decided here, not inside the badge: an empty wrapper still drew
              a blank line where a badge the headline makes redundant was (§166). */}
          {roleShown || meta ? (
            <span className="inline-flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5">
              {roleShown ? <RoleBadge role={role} size="sm" /> : null}
              {meta}
            </span>
          ) : null}
          {headline ? <p className={cn('text-xs text-muted-foreground', wrapHeadline ? 'line-clamp-2 break-words' : 'truncate')}>{headline}</p> : null}
          {reason ? (
            // Three lines: at 200px two cut «Ταιριάζει με την αναζήτησή σας:»
            // right before what it matches (docs §143).
            <p className="line-clamp-3 text-xs text-muted-foreground">
              <BilingualText en={reason.en} el={reason.el} compact wrap />
            </p>
          ) : null}
        </div>
        <div className="mt-auto flex items-center gap-1">
          <div className="min-w-0 flex-1 [&_button]:whitespace-nowrap">{action}</div>
          {more.length ? <CardMoreMenu name={name} items={more} /> : null}
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * The rail the tiles ride on (docs §131.2): a horizontal scroll with snap on
 * the faint accent wash; the page does not scroll sideways, the rail does.
 * `bare` inside a card: the card is already the surface, and the wash between
 * them drew a third frame around each person (docs §147).
 */
export function PersonTileRail({ labelEn, labelEl, bare = false, children }: {
  labelEn: string;
  labelEl: string;
  bare?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="-mx-1 snap-x snap-mandatory overflow-x-auto px-1 pb-1 [scrollbar-gutter:stable]" aria-label={bilingualAria(labelEn, labelEl)} data-rail={bare ? 'bare' : 'wash'}>
      {/* Each tile starts at 200px and grows to fill the row (capped at
          360px), so three people do not leave an empty part of the wash from
          1024 to 1920; more than fit still scroll (docs §142, §143). */}
      <div className={cn('flex w-max min-w-full gap-3 [&>*]:max-w-[360px] [&>*]:grow', bare ? 'py-0.5' : 'rounded-2xl bg-status-accent-bg/50 p-3')}>
        {children}
      </div>
    </div>
  );
}
