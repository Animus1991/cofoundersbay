'use client';

import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Gift, UserSearch } from 'lucide-react';
import type { VerificationMethod } from '@cofounderbay/shared';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { roleRing } from '@/lib/role-tone';
import { BilingualText } from '@/components/common/BilingualText';
import { KindPill } from '@/components/common/KindPill';
import { statusEl, statusEn } from '@/components/common/StatusText';
import { CMT, evidenceCopy, kindCopy } from '@/lib/i18n/strings-commitments';
import { useLanguagePreference } from '@/lib/i18n/LanguagePreferenceContext';
import { cn, initialsOf } from '@/lib/utils';
import { NonGuaranteeNote } from './NonGuaranteeNote';
import { OutcomeChip } from './OutcomeChip';
import { VerifiedBadge } from './VerifiedBadge';

/** What a need card needs to render: the API's card, the public card, or the guide's live draft. */
export type NeedCardView = {
  kind: string;
  title: string;
  exists: string;
  goal: string;
  missing: string;
  offer: { role: string; equity: string | null; hoursPerWeek: number; scope: string };
  category: string;
  place: string | null;
  isRemote: boolean;
  stage: string;
  commitment: string;
  evidence?: Array<{ id: string; count?: number; value?: boolean }>;
  version?: number;
  outcome?: 'open' | 'in_discussion' | 'agreed' | 'closed';
  closedReason?: string | null;
  owner?: { displayName: string; headline: string | null; avatarUrl?: string | null; verifiedMethods?: readonly VerificationMethod[] };
};

function Field({
  label,
  tone = 'lead',
  icon,
  children,
  className,
}: {
  label: { en: string; el: string };
  /** lead: the ask; aside: project context; offer: the terms; meta: proof. */
  tone?: 'lead' | 'aside' | 'offer' | 'meta';
  /** A 20px tinted well on the label, the card's second small mark. */
  icon?: { Icon: LucideIcon; tint: 'accent' | 'success' };
  children: ReactNode;
  className?: string;
}) {
  return (
    <div data-card-field={tone} className={className}>
      <dt className={cn(
        'flex items-center gap-1.5 text-xs card-meta font-medium text-muted-foreground',
        tone === 'offer' && 'text-primary-accessible',
      )}>
        {icon ? (
          <span className={cn(
            'flex h-5 w-5 shrink-0 items-center justify-center rounded-md',
            icon.tint === 'accent' ? 'bg-status-accent-bg text-status-accent' : 'bg-status-success-bg text-status-success',
          )} aria-hidden="true">
            <icon.Icon className="h-3 w-3" />
          </span>
        ) : null}
        <BilingualText en={label.en} el={label.el} compact wrap />
      </dt>
      <dd
        className={cn(
          'mt-0.5',
          tone === 'meta' ? 'text-xs card-meta text-muted-foreground' : 'card-body',
          tone === 'aside' && 'text-foreground',
          tone === 'lead' && 'font-medium text-foreground',
          tone === 'offer' && 'font-medium text-primary-accessible',
        )}
      >
        {children}
      </dd>
    </div>
  );
}

/**
 * A need card: three sentences and an offer, readable on one phone screen.
 *
 * The same component renders the card on its board, in lists (`compact`),
 * on the public link and as the posting guide's live preview, so what an
 * author previews is exactly what a reader sees. Equity and funding words
 * always come with the non-guarantee sentence.
 *
 * Anatomy (one left axis, five text styles and one pill), on the card
 * ladder in globals.css (title over byline over the fields' sentences):
 *   meta     kind · version as plain text, the outcome as the card's only pill
 *   title    .card-title
 *   byline   avatar, name on the subtitle step (medium, foreground), headline under it in the caption step
  *   fields   a caption over the sentence. The context is foreground-readable;
  *            the missing role stays medium. The offered terms are a spec
  *            strip — labelled cells with hairline dividers, values in the
  *            restrained accessible accent. Evidence remains a caption line.
  *            At xl the missing sentence and the strip sit side by side
  *            (5/7 of twelve), so prose never stretches to ~135ch; a
  *            compact card does the same from lg when it fills a column
  *            (`spread`), never inside a grid cell.
 *   facts    one muted line, dot-separated plain words (category, remote,
 *            place, stage) — status words are text here, not tinted pills
 *   footer   above a hairline: the non-guarantee sentence and footer note at
 *            left, actions at right
 * A phone sets captions a full step under the body, so a label never reads
 * as the same size as its sentence.
 */
export function NeedCard({
  card,
  compact = false,
  spread = false,
  showOwner = true,
  actions,
  footer,
  className,
  headingLevel = 3,
  guaranteeNote = true,
}: {
  card: NeedCardView;
  compact?: boolean;
  /**
   * True where the card fills a full-width column rather than a grid cell:
   * a compact card then spreads its fields across the width at lg like the
   * full card does at xl, instead of stacking them down the left half.
   */
  spread?: boolean;
  /** False where the reader is the author (their own list): the byline would only repeat them. */
  showOwner?: boolean;
  actions?: ReactNode;
  footer?: ReactNode;
  className?: string;
  headingLevel?: 1 | 2 | 3;
  /**
   * False where a list carries the non-guarantee sentence once for every card
   * (the wall says it under its grid); a standalone card keeps it in its own
   * footer, because a card shared on its own must still say it.
   */
  guaranteeNote?: boolean;
}) {
  const kind = kindCopy(card.kind);
  // The unit after the hours follows the reader: «40 ώρ./εβδ.», not "40 h/week".
  const perWeek = useLanguagePreference().primary === 'el' ? CMT.per_week.el : CMT.per_week.en;
  const Heading = headingLevel === 1 ? 'h1' : headingLevel === 2 ? 'h2' : 'h3';
  const evidence = (card.evidence ?? []).map(evidenceCopy).filter((pair): pair is { en: string; el: string } => Boolean(pair));
  const showsMoney = Boolean(card.offer.equity) || card.kind === 'investor_intro';
  const offerTerms: Array<{ label: { en: string; el: string }; value: ReactNode }> = [
    { label: CMT.offer_role, value: card.offer?.role || '—' },
    ...(card.offer?.equity ? [{ label: CMT.offer_equity, value: card.offer.equity }] : []),
    ...(card.offer?.hoursPerWeek ? [{ label: CMT.offer_hours, value: `${card.offer.hoursPerWeek} ${perWeek}` }] : []),
    ...(card.commitment ? [{ label: CMT.commitment, value: <BilingualText en={statusEn(card.commitment)} el={statusEl(card.commitment)} compact /> }] : []),
  ];
  const version = card.version && card.version > 1 ? card.version : null;
  const owner = showOwner ? card.owner : undefined;
  // The fields as elements, so the compact full-column card can place the
  // title beside "What is offered" (the left cell carries title + missing)
  // while the full card and the stacked variant share the one list.
  const missingField = card.missing ? (
    <Field label={CMT.missing} icon={{ Icon: UserSearch, tint: 'accent' }} className={compact ? undefined : 'xl:col-span-5'}>
      {compact ? <span className="line-clamp-2">{card.missing}</span> : card.missing}
    </Field>
  ) : null;
  const offerSpec = (
    <div data-need-card-spec="" className="mt-1 overflow-hidden rounded-lg border border-border/60">
      {/* One row of cells needs ~140px each; the card's own width decides,
          not the viewport — a compact card in a two-column wall at ~470px
          hands a ~105px cell "Συνιδρυτής, εμπορικός τομέας" and it crumbles,
          so the cells stay 2×2 until the card itself gives the strip room.
          The spreading card's strip sits in the 8/12 cell (~65% of the
          card), so it asks for ~860px of card for the same room. */}
      <dl className={cn(
        'grid grid-cols-2 gap-px bg-border/60',
        compact && spread
          ? '[@container(min-width:860px)]:grid-flow-col [@container(min-width:860px)]:auto-cols-fr'
          : '[@container(min-width:560px)]:grid-flow-col [@container(min-width:560px)]:auto-cols-fr',
      )}>
        {offerTerms.map((term) => (
          <div key={term.label.en} className="bg-card px-3 py-2">
            <dt className="text-2xs font-medium uppercase tracking-wide text-muted-foreground">
              <BilingualText en={term.label.en} el={term.label.el} compact />
            </dt>
            <dd className="card-body mt-0.5 font-medium">{term.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
  const offerField = (
    <Field label={CMT.offer} tone="offer" icon={{ Icon: Gift, tint: 'success' }} className={compact ? undefined : card.missing ? 'xl:col-span-7' : 'xl:col-span-12'}>
      {offerSpec}
      {!compact && card.offer.scope ? <span className="mt-1.5 block font-normal text-muted-foreground">{card.offer.scope}</span> : null}
    </Field>
  );
  const ownerBlock = owner ? (
    <div className="flex min-w-0 items-center gap-3 pt-1">
      <Avatar className={cn('h-11 w-11 shrink-0', roleRing('founder'))} data-keep-icon="">
        <AvatarImage src={owner.avatarUrl ?? undefined} alt="" />
        <AvatarFallback className="bg-status-accent-bg text-2xs text-foreground">{initialsOf(owner.displayName)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0">
        <Heading className="card-title text-foreground">{card.title || '—'}</Heading>
        <p className="card-subtitle card-byline flex min-w-0 items-center gap-1">
          <span className="min-w-0 truncate">{owner.displayName}</span>
          <VerifiedBadge methods={owner.verifiedMethods ?? []} variant="mark" />
        </p>
        {owner.headline ? <p className="text-xs card-meta text-muted-foreground">{owner.headline}</p> : null}
      </div>
    </div>
  ) : null;

  return (
    <article data-need-card="" className={cn('space-y-4 [container-type:inline-size]', className)}>
      {compact && spread ? (
        /* The compact card that fills a column reads as an eyebrow over two
           cells — a third to two thirds: the kind meta spans the width, then
           title and the missing person on the left, "What is offered" with
           the outcome and the spec strip on the right, its top sitting in
           the gap between the meta line and the title. */
        <div className="grid grid-cols-1 gap-y-3 lg:grid-cols-12 lg:gap-x-5">
          <div className="flex min-w-0 items-center gap-2 lg:col-span-12">
            <KindPill glyph="pact" tone="accent" en="Need" el="Ανάγκη" />
            <p className="min-w-0 text-xs card-meta text-muted-foreground">
              <BilingualText
                en={version ? `${kind.en} · ${CMT.version.en} ${version}` : kind.en}
                el={version ? `${kind.el} · ${CMT.version.el} ${version}` : kind.el}
                compact
                wrap
              />
            </p>
          </div>
          <div className="min-w-0 space-y-3 lg:col-span-4">
            {ownerBlock ?? <Heading className="card-title text-foreground">{card.title || '—'}</Heading>}
            {missingField ? <dl>{missingField}</dl> : null}
          </div>
          <div className="min-w-0 space-y-1.5 lg:col-span-8 lg:-mt-3">
            <div className="flex items-center justify-between gap-2" data-card-field="offer">
              <p className="flex items-center gap-1.5 text-xs card-meta font-medium text-primary-accessible">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-status-success-bg text-status-success" aria-hidden="true">
                  <Gift className="h-3 w-3" />
                </span>
                <BilingualText en={CMT.offer.en} el={CMT.offer.el} compact wrap />
              </p>
              {card.outcome ? <OutcomeChip outcome={card.outcome} reason={card.closedReason} /> : null}
            </div>
            {offerSpec}
          </div>
        </div>
      ) : (
        <>
          <header className="space-y-1.5">
            {/* The family's chip first, the need's own kind on the same row. */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                <KindPill glyph="pact" tone="accent" en="Need" el="Ανάγκη" />
                <p className="min-w-0 text-xs card-meta text-muted-foreground">
                  <BilingualText
                    en={version ? `${kind.en} · ${CMT.version.en} ${version}` : kind.en}
                    el={version ? `${kind.el} · ${CMT.version.el} ${version}` : kind.el}
                    compact
                    wrap
                  />
                </p>
              </div>
              {card.outcome ? <OutcomeChip outcome={card.outcome} reason={card.closedReason} /> : null}
            </div>
            {ownerBlock ?? (
              <Heading className="card-title text-foreground">{card.title || '—'}</Heading>
            )}
          </header>

          {/* The ask and the terms read side by side once the card is wide
              enough: a sentence spanning the whole card runs to ~135ch and
              loses the eye on the way back (the reason the card-body
              measure exists), so the wide card gives each half its own
              column. A compact card in a grid cell stacks. */}
          <dl className={cn('space-y-3', !compact && 'xl:grid xl:grid-cols-12 xl:gap-x-5 xl:gap-y-3 xl:space-y-0')}>
            {!compact && (card.exists || card.goal) ? (
              <div
                data-need-card-group="context"
                className="grid grid-cols-1 gap-y-2 md:grid-cols-2 md:gap-x-4 xl:col-span-12"
              >
                {card.exists ? <Field label={CMT.exists} tone="aside">{card.exists}</Field> : null}
                {card.goal ? <Field label={CMT.goal} tone="aside">{card.goal}</Field> : null}
              </div>
            ) : null}
            {missingField}
            {offerField}
            {!compact && evidence.length ? (
              <Field label={CMT.evidence} tone="meta" className="xl:col-span-12">
                <ul className="facts-dotted flex flex-wrap gap-x-2">
                  {evidence.map((pair) => (
                    <li key={pair.en}><BilingualText en={pair.en} el={pair.el} compact /></li>
                  ))}
                </ul>
              </Field>
            ) : null}
          </dl>
        </>
      )}

      <ul aria-label={`${CMT.filters.en} · ${CMT.filters.el}`} className="facts-dotted flex flex-wrap gap-x-2 gap-y-0.5 text-xs card-meta text-muted-foreground">
        {card.category ? <li>{card.category}</li> : null}
        {card.isRemote ? <li><BilingualText en={CMT.remote.en} el={CMT.remote.el} compact /></li> : null}
        {card.place ? <li>{card.place}</li> : null}
        {card.stage && !compact ? <li><BilingualText en={statusEn(card.stage)} el={statusEl(card.stage)} compact /></li> : null}
      </ul>

      {showsMoney || footer || actions ? (
        <footer className="space-y-3 border-t border-border pt-3">
          {showsMoney && guaranteeNote ? <NonGuaranteeNote /> : null}
          {footer || actions ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {footer}
              {actions ? <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div> : null}
            </div>
          ) : null}
        </footer>
      ) : null}
    </article>
  );
}
