import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { BilingualText } from '@/components/common/BilingualText';

/**
 * The way from a home section to its page ("All", "Όλοι"), with an
 * arrow (docs §143). In the Studio theme a link is ink like the text around
 * it, so the bare word read as a label, not something to press.
 */
export function SectionLink({ href, en, el, className, arrow = true, ...rest }: {
  href: string;
  en: string;
  el: string;
  className?: string;
  /** «Όλη η ροή» goes without one (the owner, docs §176). */
  arrow?: boolean;
} & Record<`data-${string}`, string>) {
  return (
    <Link
      href={href}
      data-section-link=""
      className={`tap-extend-y group inline-flex shrink-0 items-center gap-1 text-sm font-medium text-primary-accessible hover:underline ${className ?? ''}`}
      {...rest}
    >
      <BilingualText en={en} el={el} compact />
      {arrow ? (
        // A quiet arrow on the way to a section's page (the owner, docs §181).
        <span data-keep-icon="" data-section-arrow="" className="inline-flex opacity-60 transition-opacity group-hover:opacity-100" aria-hidden="true">
          <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
        </span>
      ) : null}
    </Link>
  );
}
