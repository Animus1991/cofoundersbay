'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { useI18n } from '@/components/common/I18nProvider';
import { cn } from '@/lib/utils';

/**
 * A post's or a comment's words with what in them can be followed (docs
 * §190): a #topic opens the feed narrowed to it, an @name opens that
 * member's profile, a web address opens in a new tab. Everything else is
 * the writer's text as written. The links stand above a card's own link
 * (`relative z-[2]`), so they answer before the card does.
 */
const TOKEN = /@\[([^\]\n]{1,80})\]\(([\w-]{1,64})\)|(^|[^\p{L}\p{N}_/&#])#([\p{L}\p{N}_-]{2,40})|(https?:\/\/[^\s<>"')\]]+[^\s<>"')\].,;:!?])/gu;

const LINK = 'relative z-[2] font-medium text-primary-accessible underline-offset-4 hover:underline';

export function PostText({ text: source, className, as: Tag = 'p' }: { text: string; className?: string; as?: 'p' | 'div' | 'span' }) {
  // The page's language is applied to the whole text first: split into
  // links below, a sentence the catalogue knows would no longer match it
  // node by node, and the demo's posts would read in English.
  const { t } = useI18n();
  const text = t(source);
  const parts: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const at = m.index ?? 0;
    if (m[1] !== undefined) {
      // @[Name](id)
      parts.push(text.slice(last, at));
      parts.push(<Link key={at} href={`/profiles/${encodeURIComponent(m[2])}`} className={LINK} data-post-mention="">@{m[1]}</Link>);
      last = at + m[0].length;
    } else if (m[4] !== undefined) {
      // A #topic, after the character that is not part of it.
      const lead = m[3] ?? '';
      parts.push(text.slice(last, at + lead.length));
      parts.push(<Link key={at} href={`/feed?tag=${encodeURIComponent(m[4].toLowerCase())}`} className={LINK} data-post-tag="">#{m[4]}</Link>);
      last = at + m[0].length;
    } else if (m[5] !== undefined) {
      parts.push(text.slice(last, at));
      parts.push(
        <a key={at} href={m[5]} target="_blank" rel="noopener noreferrer nofollow ugc" className={cn(LINK, 'break-all')} data-post-url="">
          {m[5].replace(/^https?:\/\/(www\.)?/, '')}
        </a>,
      );
      last = at + m[0].length;
    }
  }
  parts.push(text.slice(last));
  return <Tag className={cn('whitespace-pre-wrap break-words', className)}>{parts}</Tag>;
}
