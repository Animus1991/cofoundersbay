'use client';

import type { ReactNode } from 'react';
import { updateMentionsMoney } from '@cofounderbay/shared';
import { BilingualText } from '@/components/common/BilingualText';
import { RelativeTime } from '@/components/common/RelativeTime';
import { NonGuaranteeNote } from '@/components/commitments/NonGuaranteeNote';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { cn, initialsOf } from '@/lib/utils';
import { CardFoot, CardHead } from '@/components/common/CardAnatomy';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';

/**
 * One founder update: who, when, what moved, a few figures, what is needed.
 * Money in it brings the non-guarantee note, as everywhere else.
 */
export function UpdateCard({
  update,
  actions,
  highlight,
  foot,
}: {
  update: {
    id?: string;
    author: { displayName: string; headline: string | null; avatarUrl: string | null; /** The founder's company logo, when they set one. */ logoUrl?: string | null };
    title: string;
    body: string;
    metrics: Array<{ label: string; value: string }>;
    asks: string[];
    visibility: 'followers' | 'public';
    createdAt: string;
  };
  actions?: ReactNode;
  highlight?: boolean;
  /** Its reactions and conversation (docs §189), under everything else. */
  foot?: ReactNode;
}) {
  // The update's title is the card's title and the author is the line under
  // it, beside their avatar; the body, figures and asks read a notch under
  // both and start on the avatar's edge. The body and the figures used to
  // match or outrank the title.
  return (
    <article
      id={update.id ? `update-${update.id}` : undefined}
      aria-labelledby={update.id ? `update-title-${update.id}` : undefined}
    >
      <Card className={cn('card-interactive transition-all hover:border-primary/20 [container-type:inline-size]', highlight && 'border-primary/40')}>
        <CardContent className="space-y-3">
          {/* The card reads as eight equal widths (`.card-eighths`): the
              author's identity holds the first two; the update's zone holds
              the rest — the title and the visibility pill run to the card's
              edge while the body is bound to the middle five eighths. */}
          <div className="card-eighths">
            <div className="eighths-head space-y-2">
              <CardHead
                mark={update.author?.logoUrl ? (
                  // The company's logo with the founder's face on its corner
                  // (docs §115): an update is about the company, sent by a person.
                  <span className="relative block h-10 w-10 shrink-0" data-keep-icon="" data-update-logo="">
                    <Avatar className="h-10 w-10 rounded-xl">
                      <AvatarImage src={update.author.logoUrl} alt="" className="rounded-xl" />
                      <AvatarFallback className="rounded-xl bg-primary/10 font-semibold text-primary-accessible">{initialsOf(update.author.displayName)}</AvatarFallback>
                    </Avatar>
                    <Avatar className="absolute -bottom-1 -right-1 h-5 w-5 border-2 border-card">
                      {update.author.avatarUrl ? <AvatarImage src={update.author.avatarUrl} alt="" /> : null}
                      <AvatarFallback className="bg-primary/10 text-2xs font-semibold text-primary-accessible">{initialsOf(update.author.displayName)}</AvatarFallback>
                    </Avatar>
                  </span>
                ) : (
                  <Avatar className="h-10 w-10" data-keep-icon="">
                    {update.author?.avatarUrl ? <AvatarImage src={update.author.avatarUrl} alt="" /> : null}
                    <AvatarFallback className="bg-primary/10 font-semibold text-primary-accessible">{initialsOf(update.author?.displayName ?? '')}</AvatarFallback>
                  </Avatar>
                )}
                title={<span className="font-medium text-foreground">{update.author?.displayName}</span>}
                subtitle={update.author?.headline ?? undefined}
                meta={update.createdAt ? <RelativeTime date={update.createdAt} /> : undefined}
              />
            </div>
            <div className="eighths-zone">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 id={update.id ? `update-title-${update.id}` : undefined} className="card-title break-words text-foreground">{update.title}</h3>
                <Badge variant="outline" className="text-xs font-normal text-muted-foreground">
                  {/* Who may read it: a bare «Ακόλουθοι» under the headline read as a count. */}
                  <BilingualText en={update.visibility === 'public' ? 'Public' : 'Followers only'} el={update.visibility === 'public' ? 'Δημόσια' : 'Μόνο για ακολούθους'} compact />
                </Badge>
              </div>
              {/* `.eighths-text`: the body's five eighths are the zone's own
                  columns (3–7 of the card's eight), so the bound is a column
                  line, not a percentage approximation of one. */}
              <p className="eighths-text card-body whitespace-pre-line text-foreground first-letter:uppercase">{update.body}</p>
              {update.metrics?.length ? (
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
                  {update.metrics.map((m, i) => (
                    <div key={i} className="min-w-0">
                      <dt className="text-xs text-muted-foreground">{m.label}</dt>
                      <dd className="card-body font-semibold tabular-nums text-foreground">{m.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </div>
            {update.asks?.length ? (
              /* The asks read as one dotted-facts row under the columns — the
                 card's facts row, from the left edge, not a stacked list. */
              <div className="card-eighths-facts space-y-1">
                <p className="text-xs font-medium text-muted-foreground"><BilingualText en="What would help" el="Τι θα βοηθούσε" compact /></p>
                <ul className="facts-dotted card-body flex flex-wrap gap-x-2 gap-y-0.5 text-foreground">
                  {update.asks.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
          {updateMentionsMoney(update) ? <NonGuaranteeNote /> : null}
          {actions ? <CardFoot>{actions}</CardFoot> : null}
          {foot}
        </CardContent>
      </Card>
    </article>
  );
}
