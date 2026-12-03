'use client';

import { forwardRef, useEffect, useId, useImperativeHandle, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Textarea, type TextareaProps } from '@/components/ui/textarea';
import { searchProfiles, type SearchHit } from '@/lib/api';
import { activeMention, type Mention } from '@/lib/mentions';
import { qk } from '@/lib/query-keys';
import { roleTone } from '@/lib/role-tone';
import { cn, initialsOf } from '@/lib/utils';

type Props = Omit<TextareaProps, 'value' | 'onChange'> & {
  value: string;
  onValueChange: (text: string) => void;
  /** The members picked so far; the field adds to them. */
  mentions: readonly Mention[];
  onMentionsChange: (mentions: Mention[]) => void;
};

/**
 * A field that names members (docs §190): «@» and a few letters bring up
 * the members who match, the arrows move through them, Enter or Tab picks
 * one and Escape closes the list. The field shows «@Maria Kosta»; the
 * caller turns picked names into mentions when it sends (`toStored`).
 */
export const MentionField = forwardRef<HTMLTextAreaElement, Props>(function MentionField(
  { value, onValueChange, mentions, onMentionsChange, onKeyDown, onBlur, ...rest },
  ref,
) {
  const inner = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => inner.current as HTMLTextAreaElement);
  const listId = useId();
  const [active, setActive] = useState<{ start: number; query: string } | null>(null);
  const [index, setIndex] = useState(0);
  // A short pause before asking, so one name is one read.
  const [query, setQuery] = useState('');
  useEffect(() => {
    const t = window.setTimeout(() => setQuery(active?.query ?? ''), 150);
    return () => window.clearTimeout(t);
  }, [active?.query]);
  const people = useQuery({
    queryKey: qk('search', 'profiles', 'mention', query),
    queryFn: () => searchProfiles({ q: query, limit: 6 }),
    enabled: query.length >= 1,
    staleTime: 60_000,
    retry: 0,
  });
  const options: SearchHit[] = (people.data?.hits ?? []).filter((h) => h?.userId).slice(0, 6);
  const open = Boolean(active) && query.length >= 1 && options.length > 0;

  const track = (el: HTMLTextAreaElement) => {
    setActive(activeMention(el.value, el.selectionStart ?? el.value.length));
    setIndex(0);
  };

  const pick = (hit: SearchHit) => {
    const el = inner.current;
    if (!el || !active) return;
    const caret = el.selectionStart ?? value.length;
    const name = hit.displayName;
    const before = value.slice(0, active.start);
    const next = `${before}@${name} ${value.slice(caret)}`;
    onValueChange(next);
    if (!mentions.some((m) => m.id === hit.userId)) onMentionsChange([...mentions, { id: hit.userId, name }]);
    setActive(null);
    window.requestAnimationFrame(() => {
      const at = before.length + name.length + 2;
      el.focus();
      el.setSelectionRange(at, at);
    });
  };

  return (
    <div className="relative">
      <Textarea
        ref={inner}
        value={value}
        onChange={(e) => { onValueChange(e.target.value); track(e.target); }}
        onClick={(e) => track(e.currentTarget)}
        onKeyDown={(e) => {
          if (open) {
            if (e.key === 'ArrowDown') { e.preventDefault(); setIndex((i) => (i + 1) % options.length); return; }
            if (e.key === 'ArrowUp') { e.preventDefault(); setIndex((i) => (i - 1 + options.length) % options.length); return; }
            if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(options[index] ?? options[0]); return; }
            if (e.key === 'Escape') { e.preventDefault(); setActive(null); return; }
          }
          onKeyDown?.(e);
        }}
        onBlur={(e) => { window.setTimeout(() => setActive(null), 150); onBlur?.(e); }}
        aria-autocomplete="list"
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${index}` : undefined}
        {...rest}
      />
      {open ? (
        <ul
          id={listId}
          role="listbox"
          aria-label="Members · Μέλη"
          className="absolute start-0 top-full z-[70] mt-1 w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-border/60 bg-popover p-1.5 text-popover-foreground shadow-lg"
          data-mention-list=""
        >
          {options.map((hit, i) => (
            <li
              key={hit.userId}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === index}
              onMouseDown={(e) => { e.preventDefault(); pick(hit); }}
              onMouseEnter={() => setIndex(i)}
              className={cn('flex cursor-pointer items-center gap-2.5 rounded-xl px-2 py-1.5', i === index && 'bg-muted')}
            >
              <Avatar className="h-7 w-7 shrink-0">
                {hit.avatarUrl ? <AvatarImage src={hit.avatarUrl} alt="" /> : null}
                <AvatarFallback className={cn('text-xs font-semibold', roleTone(hit.role))}>{initialsOf(hit.displayName)}</AvatarFallback>
              </Avatar>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-foreground">{hit.displayName}</span>
                {hit.headline ? <span className="block truncate text-xs text-muted-foreground">{hit.headline}</span> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
});
