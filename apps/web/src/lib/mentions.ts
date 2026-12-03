/**
 * A member named in a post or a comment (docs §190). Stored as
 * `@[Maria Kosta](id)` — the server tells them, the page links them — and
 * written and read as `@Maria Kosta`: the field shows the name, and the
 * token is made from the names picked from its suggestions when it sends.
 */

export const MENTION = /@\[([^\]\n]{1,80})\]\(([\w-]{1,64})\)/g;

export type Mention = { id: string; name: string };

/** The text as a reader says it: `@Maria Kosta`, never the stored token. */
export function plainMentions(text: string): string {
  return text.replace(MENTION, (_m, name: string) => `@${name}`);
}

/** A stored text for its field: the names it shows and who they are. */
export function toDisplay(stored: string): { text: string; mentions: Mention[] } {
  const mentions: Mention[] = [];
  const text = stored.replace(MENTION, (_m, name: string, id: string) => {
    if (!mentions.some((m) => m.id === id)) mentions.push({ id, name });
    return `@${name}`;
  });
  return { text, mentions };
}

/**
 * What the field sends: every `@Name` still written as it was picked turns
 * into its token; a name the writer changed afterwards stays plain text.
 */
export function toStored(text: string, mentions: readonly Mention[]): string {
  let out = text;
  for (const m of mentions) {
    const plain = `@${m.name}`;
    let from = 0;
    for (;;) {
      const at = out.indexOf(plain, from);
      if (at < 0) break;
      // Not the start of a longer name: «@Maria Kostas» is someone else.
      const next = out.charAt(at + plain.length);
      if (next && /[\p{L}\p{N}_]/u.test(next)) { from = at + plain.length; continue; }
      const token = `@[${m.name}](${m.id})`;
      out = `${out.slice(0, at)}${token}${out.slice(at + plain.length)}`;
      from = at + token.length;
    }
  }
  return out;
}

/** The `@query` the caret is in, if any: what the suggestions look for. */
export function activeMention(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const m = before.match(/(^|\s)@([\p{L}\p{N}._-]{1,30})$/u);
  if (!m) return null;
  return { start: caret - m[2].length - 1, query: m[2] };
}
