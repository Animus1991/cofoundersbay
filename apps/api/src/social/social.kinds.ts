/**
 * The shared social layer's vocabulary (docs §189): what can be answered,
 * the one word a reaction carries for each kind, the limits, and the English
 * titles of its notifications (the web reads them in Greek through
 * `lib/notification-text.ts`). Pure, so the words and the grouping can be
 * tested without a database.
 */

export const SOCIAL_KINDS = ['post', 'update', 'need', 'event', 'program', 'group_post'] as const;
export type SocialKindName = (typeof SOCIAL_KINDS)[number];

export const SOCIAL_LIMITS = {
  /** A comment's words. */
  comment: 2000,
  /** Top-level comments per read; their replies come with them. */
  page: 30,
  /** Subjects per summary read (one wall page and its neighbours). */
  summary: 80,
  /** Faces in the "who reacted" list. */
  reactors: 100,
  /** Saved things per read of the Saved page. */
  saved: 200,
  /** Days an unread grouped notification keeps gathering names. */
  groupDays: 7,
} as const;

export function readKind(value: unknown): SocialKindName | null {
  return typeof value === 'string' && (SOCIAL_KINDS as readonly string[]).includes(value) ? (value as SocialKindName) : null;
}

const ID = /^[\w.:-]{1,120}$/;

/** `update:2f6…` → its kind and id; anything else → null. */
export function readSubjectKey(value: string): { kind: SocialKindName; id: string } | null {
  const at = value.indexOf(':');
  if (at <= 0) return null;
  const kind = readKind(value.slice(0, at));
  const id = value.slice(at + 1);
  return kind && ID.test(id) ? { kind, id } : null;
}

export const subjectKey = (kind: SocialKindName, id: string) => `${kind}:${id}`;

/**
 * The one word a reaction says (docs §189, §191): «Συγχαρητήρια» for a
 * milestone — a post of that kind or an update that carries one — and «Μου
 * αρέσει» for everything else. Never a palette, never the reader's choice.
 */
export type ReactionWord = 'like' | 'congrats';

const MILESTONE_POSTS = new Set(['milestone_share']);

export function reactionWord(kind: SocialKindName, facts: { postType?: string | null; milestone?: boolean }): ReactionWord {
  if (kind === 'post' && facts.postType && MILESTONE_POSTS.has(facts.postType)) return 'congrats';
  if (kind === 'update' && facts.milestone) return 'congrats';
  return 'like';
}

/** Under a question or a request for help a comment is an answer: «Χρήσιμο», not «Μου αρέσει». */
export type CommentWord = 'like' | 'useful';

const ANSWERED_POSTS = new Set(['question', 'help_request']);

export function commentWord(kind: SocialKindName, postType?: string | null): CommentWord {
  return kind === 'post' && postType && ANSWERED_POSTS.has(postType) ? 'useful' : 'like';
}

/** What the notification calls the thing that was answered, after "your". */
export const SUBJECT_NOUN: Record<SocialKindName, string> = {
  post: 'post',
  update: 'update',
  need: 'need',
  event: 'event',
  program: 'programme',
  group_post: 'group post',
};

/**
 * One line for many people (docs §189): "Maria Kosta reacted to your post",
 * "Maria Kosta and 4 others commented on your update". The newest name
 * leads; the count is everyone else.
 */
export function groupedTitle(verb: 'reacted to' | 'commented on' | 'shared', names: readonly string[], kind: SocialKindName): string {
  const lead = names[0] || 'A member';
  const others = Math.max(0, names.length - 1);
  const who = others === 0 ? lead : `${lead} and ${others} ${others === 1 ? 'other' : 'others'}`;
  return `${who} ${verb} your ${SUBJECT_NOUN[kind]}`;
}

export const GROUPED_VERB = {
  feed_reaction: 'reacted to',
  feed_comment: 'commented on',
  feed_repost: 'shared',
} as const;

export type GroupedType = keyof typeof GROUPED_VERB;

/** Where a subject is read: the page a notification opens. */
export function subjectLink(kind: SocialKindName, id: string, extra: { groupId?: string | null } = {}): string {
  const e = encodeURIComponent(id);
  switch (kind) {
    case 'post': return `/feed/${e}`;
    case 'update': return `/updates?update=${e}`;
    case 'need': return `/commitments/${e}`;
    case 'event': return `/events/${e}`;
    case 'program': return `/programs/${e}`;
    case 'group_post': return extra.groupId ? `/groups/${encodeURIComponent(extra.groupId)}?post=${e}` : '/groups';
  }
}

/**
 * A member named in a post or a comment (docs §190): `@[Maria Kosta](id)`,
 * written by the field's suggestions, read back as a link to the profile.
 */
export const MENTION = /@\[([^\]\n]{1,80})\]\(([\w-]{1,64})\)/g;

/** The members a text names, once each, at most ten. */
export function readMentions(text: string): Array<{ id: string; name: string }> {
  const seen = new Map<string, string>();
  for (const m of text.matchAll(MENTION)) if (!seen.has(m[2]) && seen.size < 10) seen.set(m[2], m[1]);
  return [...seen].map(([id, name]) => ({ id, name }));
}

/** The text as a reader says it: `@Maria Kosta`, never the stored token. */
export function plainText(text: string): string {
  return text.replace(MENTION, (_m, name: string) => `@${name}`);
}

/** The first words of a text, for a notification's body or a title. */
export function snippet(text: string, max = 160): string {
  const flat = plainText(text).replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}
