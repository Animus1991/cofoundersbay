import type { SavedThing, SocialComment, SocialKind, SocialPerson, SocialSummary, SocialThread } from '@/lib/social';
import { DemoRefusal } from './demo-refusal';

/**
 * The social layer in the demo (docs §189): reactions, conversations with
 * replies, saves and the author's view count under updates, needs, events,
 * programmes and posts. A few of the sample things carry answers from the
 * sample members; what the reader does is kept for the session under one
 * `cfb:demo-` key, as every writing demo does (docs §111), and read over the
 * samples, so a reaction survives a reload and the next session starts clean.
 */

const STORE_KEY = 'cfb:demo-social';
const ME_ID = 'preview-demo-user';
const ME: SocialPerson = { id: ME_ID, displayName: 'Alex Demo', avatarUrl: null, headline: 'Founder exploring CoFounderBay', role: 'founder' };

const PEOPLE: Record<string, SocialPerson> = {
  marcus: { id: 'user-marcus', displayName: 'Marcus Chen', avatarUrl: null, headline: 'Technical cofounder · Full-stack', role: 'cofounder' },
  sarah: { id: 'user-sarah', displayName: 'Dr. Sarah Kim', avatarUrl: null, headline: 'Startup mentor · Former product lead · 3x founder', role: 'mentor' },
  elena: { id: 'user-elena', displayName: 'Elena Papadopoulos', avatarUrl: null, headline: 'Founder & CEO at Harbor', role: 'founder' },
  sofia: { id: 'user-sofia', displayName: 'Sofia Alexiou', avatarUrl: null, headline: 'Founder at Meltemi', role: 'founder' },
  giorgos: { id: 'user-giorgos', displayName: 'Giorgos Vlachos', avatarUrl: null, headline: 'Founder at Agora B2B', role: 'founder' },
};
const REACTOR_ORDER = [PEOPLE.sarah, PEOPLE.marcus, PEOPLE.giorgos, PEOPLE.elena, PEOPLE.sofia];

type Seed = {
  reactions: number;
  word?: 'like' | 'congrats';
  /** The reader wrote it: only they are told how many saw it. */
  mine?: boolean;
  views?: number;
  comments?: Array<Omit<SocialComment, 'replies' | 'mine' | 'liked' | 'hidden' | 'editedAt'> & { replies?: Array<Omit<SocialComment, 'replies' | 'mine' | 'liked' | 'hidden' | 'editedAt'>> }>;
};

const at = (iso: string) => iso;
const c = (id: string, author: SocialPerson, content: string, createdAt: string, likes = 0, parentId: string | null = null) => ({ id, parentId, author, content, createdAt, likes });

/** The sample things that already have answers; everything else starts at none. */
const SEEDS: Record<string, Seed> = {
  'update:upd-elena-1': {
    reactions: 9,
    comments: [
      { ...c('sc-u1a', PEOPLE.sarah, 'Four live in a quarter is real pull. Which one renewed first?', at('2026-09-05T09:20:00.000Z'), 2), replies: [c('sc-u1a-r', PEOPLE.elena, 'The accelerator in Patras — they asked to add a second cohort.', at('2026-09-05T10:02:00.000Z'), 1, 'sc-u1a')] },
      c('sc-u1b', PEOPLE.giorgos, 'Would like to see the cohort retention when you have it.', at('2026-09-05T13:41:00.000Z')),
    ],
  },
  'update:upd-sofia-1': {
    reactions: 5,
    comments: [c('sc-u2a', PEOPLE.marcus, 'Ferry operators are a hard first customer. Well done getting two.', at('2026-09-02T16:10:00.000Z'), 1)],
  },
  'update:upd-me-1': {
    reactions: 4,
    mine: true,
    views: 37,
    comments: [c('sc-u3a', PEOPLE.sarah, 'Twelve interviews in a month is the right pace. What surprised you most?', at('2026-09-06T08:15:00.000Z'))],
  },
  'need:need-harbor': {
    reactions: 3,
    comments: [c('sc-n1a', PEOPLE.marcus, 'Is this remote, or two days a week in Athens?', at('2026-09-04T11:30:00.000Z'))],
  },
  'need:need-athens-intros': { reactions: 2 },
  // The host answers under her own event.
  'event:ev-demo-day': {
    reactions: 6,
    comments: [
      { ...c('sc-e1a', PEOPLE.sofia, 'Is it in English or Greek?', at('2026-09-03T18:00:00.000Z')), replies: [c('sc-e1b', PEOPLE.elena, 'Both — the pitches in English, the tables in whatever works.', at('2026-09-03T18:25:00.000Z'), 2, 'sc-e1a')] },
      c('sc-e1c', PEOPLE.marcus, 'Will the decks be shared afterwards?', at('2026-09-04T08:10:00.000Z')),
    ],
  },
  'program:prog-seed-autumn-2026': {
    reactions: 4,
    comments: [c('sc-p1a', PEOPLE.giorgos, 'Does the programme take teams before incorporation?', at('2026-09-01T12:00:00.000Z'))],
  },
};

type Store = {
  reacted: Record<string, boolean>;
  saved: Record<string, { on: boolean; at: string }>;
  added: Record<string, SocialComment[]>;
  edits: Record<string, { content: string; editedAt: string }>;
  deleted: string[];
  likes: Record<string, boolean>;
  hidden: Record<string, boolean>;
  viewed: string[];
};

const EMPTY: Store = { reacted: {}, saved: {}, added: {}, edits: {}, deleted: [], likes: {}, hidden: {}, viewed: [] };

function readStore(): Store {
  if (typeof window === 'undefined') return { ...EMPTY };
  try {
    const raw = sessionStorage.getItem(STORE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<Store>) : {};
    return { ...EMPTY, ...parsed };
  } catch {
    return { ...EMPTY };
  }
}

function writeStore(store: Store): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    /* a blocked write costs persistence, not the answer on screen */
  }
}

/** What the demo knows of a post from the feed's samples, the reader's posts and the session. */
export type DemoPostBase = { likes: number; isLiked: boolean; isBookmarked: boolean; comments: number; reaction: 'like' | 'congrats'; mine: boolean; type: string; savedAt?: string };

export type SocialWorldContext = {
  post: (id: string) => DemoPostBase | null;
  /** A post's sample comments and the ones written before this layer (docs §188). */
  postComments: (id: string) => Array<{ id: string; author: { id: string; displayName: string; avatarUrl?: string; headline?: string; role?: string }; content: string; createdAt: string }>;
  /** A thing's title and who it is from, for the Saved page. */
  describe: (kind: SocialKind, id: string) => { title: string; from: SavedThing['from'] } | null;
  /** The post's like and save, as the feed's own store toggles them. */
  togglePost: (id: string, what: 'like' | 'bookmark') => void;
  /** Every post the demo serves, for finding a comment by its id. */
  postIds: () => string[];
};

const keyOf = (kind: SocialKind, id: string) => `${kind}:${id}`;

function baseComments(kind: SocialKind, id: string, ctx: SocialWorldContext): SocialComment[] {
  const blank = { mine: false, liked: false, hidden: false, editedAt: null } as const;
  if (kind === 'post') {
    return ctx.postComments(id).map((x) => ({
      ...blank,
      id: x.id,
      parentId: null,
      author: { id: x.author?.id ?? '', displayName: x.author?.displayName ?? 'Member', avatarUrl: x.author?.avatarUrl ?? null, headline: x.author?.headline ?? null, role: x.author?.role ?? null },
      content: x.content,
      createdAt: x.createdAt,
      likes: 0,
      replies: [],
      mine: x.author?.id === ME_ID || x.author?.id === 'me',
    }));
  }
  return (SEEDS[keyOf(kind, id)]?.comments ?? []).map((x) => ({
    ...blank,
    ...x,
    replies: (x.replies ?? []).map((r) => ({ ...blank, ...r, replies: [] })),
  }));
}

/** The conversation as this session left it: added, edited, deleted, liked, hidden. */
function thread(kind: SocialKind, id: string, ctx: SocialWorldContext, store: Store): SocialComment[] {
  const key = keyOf(kind, id);
  const all = [...baseComments(kind, id, ctx)];
  for (const added of store.added[key] ?? []) {
    if (added.parentId) {
      const parent = all.find((x) => x.id === added.parentId);
      if (parent) parent.replies = [...parent.replies, added];
    } else {
      all.push({ ...added, replies: [] });
    }
  }
  const dress = (x: SocialComment): SocialComment | null => {
    if (store.deleted.includes(x.id)) return null;
    const edit = store.edits[x.id];
    const baseLiked = x.liked;
    const liked = store.likes[x.id] ?? baseLiked;
    return {
      ...x,
      content: edit?.content ?? x.content,
      editedAt: edit?.editedAt ?? x.editedAt,
      liked,
      likes: Math.max(0, x.likes + (liked === baseLiked ? 0 : liked ? 1 : -1)),
      hidden: store.hidden[x.id] ?? x.hidden,
      replies: x.replies.map(dress).filter((r): r is SocialComment => Boolean(r)),
    };
  };
  return all.map(dress).filter((x): x is SocialComment => Boolean(x));
}

function isMine(kind: SocialKind, id: string, ctx: SocialWorldContext): boolean {
  if (kind === 'post') return Boolean(ctx.post(id)?.mine);
  return Boolean(SEEDS[keyOf(kind, id)]?.mine);
}

function visibleFor(list: SocialComment[], moderator: boolean): SocialComment[] {
  return list
    .filter((x) => moderator || !x.hidden || x.mine)
    .map((x) => ({ ...x, replies: x.replies.filter((r) => moderator || !r.hidden || r.mine) }));
}

const countOf = (list: SocialComment[]) => list.reduce((n, x) => n + (x.hidden ? 0 : 1) + x.replies.filter((r) => !r.hidden).length, 0);

function summaryOf(kind: SocialKind, id: string, ctx: SocialWorldContext, store: Store): SocialSummary | null {
  const key = keyOf(kind, id);
  const seed = SEEDS[key];
  const mine = isMine(kind, id, ctx);
  if (kind === 'post') {
    // The post as the feed serves it already counts the session's comments.
    const post = ctx.post(id);
    if (!post) return null;
    return {
      reactions: post.likes, reacted: post.isLiked, comments: Math.max(0, post.comments), saved: post.isBookmarked,
      word: post.reaction, commentWord: post.type === 'question' ? 'useful' : 'like', views: mine ? 0 : null, mine,
    };
  }
  const reacted = store.reacted[key] ?? false;
  return {
    reactions: (seed?.reactions ?? 0) + (reacted ? 1 : 0),
    reacted,
    comments: countOf(thread(kind, id, ctx, store)),
    saved: store.saved[key]?.on ?? false,
    word: seed?.word ?? 'like',
    commentWord: 'like',
    views: mine ? (seed?.views ?? 0) : null,
    mine,
  };
}

function findComment(commentId: string, ctx: SocialWorldContext, store: Store): { kind: SocialKind; id: string; comment: SocialComment } | null {
  const keys = new Set([...Object.keys(SEEDS), ...Object.keys(store.added), ...ctx.postIds().map((id) => keyOf('post', id))]);
  for (const key of keys) {
    const [kind, ...rest] = key.split(':');
    const id = rest.join(':');
    for (const x of thread(kind as SocialKind, id, ctx, store)) {
      if (x.id === commentId) return { kind: kind as SocialKind, id, comment: x };
      const reply = x.replies.find((r) => r.id === commentId);
      if (reply) return { kind: kind as SocialKind, id, comment: reply };
    }
  }
  return null;
}

function readContent(body: Record<string, unknown>): string {
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  if (!content) throw new DemoRefusal(400, 'A comment needs some text', { messageEl: 'Το σχόλιο χρειάζεται κείμενο.' });
  if (content.length > 2000) throw new DemoRefusal(400, 'A comment is at most 2000 characters', { messageEl: 'Ένα σχόλιο έχει έως 2000 χαρακτήρες.' });
  return content;
}

const KINDS = new Set<SocialKind>(['post', 'update', 'need', 'event', 'program', 'group_post']);

/**
 * The demo's answers for `/api/social/*` (docs §189), or `undefined` for a
 * path that is not the social layer's.
 */
export function previewSocialApi(pathname: string, method: string, body: Record<string, unknown>, search: URLSearchParams, ctx: SocialWorldContext): unknown {
  if (!pathname.startsWith('/api/social/')) return undefined;
  const store = readStore();

  if (pathname === '/api/social/summary') {
    const items: Record<string, SocialSummary> = {};
    for (const raw of (search.get('keys') ?? '').split(',').map((k) => k.trim()).filter(Boolean)) {
      const at2 = raw.indexOf(':');
      const kind = raw.slice(0, at2) as SocialKind;
      if (!KINDS.has(kind)) continue;
      const s = summaryOf(kind, raw.slice(at2 + 1), ctx, store);
      if (s) items[raw] = s;
    }
    return { items };
  }

  if (pathname === '/api/social/saved') {
    const items: SavedThing[] = [];
    // Posts keep their save in the feed's own store (docs §190).
    for (const id of ctx.postIds()) {
      const p = ctx.post(id);
      if (!p?.isBookmarked) continue;
      const d = ctx.describe('post', id);
      if (d) items.push({ kind: 'post', id, title: d.title, link: `/feed/${encodeURIComponent(id)}`, from: d.from, savedAt: p.savedAt ?? new Date(0).toISOString() });
    }
    for (const [key, v] of Object.entries(store.saved)) {
      if (!v.on) continue;
      const [kind, ...rest] = key.split(':');
      const id = rest.join(':');
      const d = ctx.describe(kind as SocialKind, id);
      if (d) items.push({ kind: kind as SocialKind, id, title: d.title, link: '', from: d.from, savedAt: v.at });
    }
    return { items: items.sort((a, b) => b.savedAt.localeCompare(a.savedAt)) };
  }

  const one = pathname.match(/^\/api\/social\/comments\/([^/]+)(\/like|\/hide)?$/);
  if (one) {
    const commentId = decodeURIComponent(one[1]);
    const found = findComment(commentId, ctx, store);
    if (!found) throw new DemoRefusal(404, 'Comment not found', { messageEl: 'Το σχόλιο δεν βρέθηκε.' });
    if (one[2] === '/like') {
      const now = !found.comment.liked;
      store.likes[commentId] = now;
      writeStore(store);
      return { liked: now, likes: Math.max(0, found.comment.likes + (now ? 1 : -1)) };
    }
    if (one[2] === '/hide') {
      if (!isMine(found.kind, found.id, ctx)) throw new DemoRefusal(403, 'Only the author of what it answers can hide a comment', { messageEl: 'Μόνο ο συντάκτης μπορεί να κρύψει ένα σχόλιο.' });
      store.hidden[commentId] = method === 'POST';
      writeStore(store);
      return { hidden: method === 'POST' };
    }
    if (!found.comment.mine) throw new DemoRefusal(403, 'Only its writer can change a comment', { messageEl: 'Μόνο όποιος το έγραψε μπορεί να το αλλάξει.' });
    if (method === 'PATCH') {
      const content = readContent(body);
      store.edits[commentId] = { content, editedAt: new Date().toISOString() };
      writeStore(store);
      return { comment: { ...found.comment, content, editedAt: store.edits[commentId].editedAt } };
    }
    if (method === 'DELETE') {
      const gone = [commentId, ...found.comment.replies.map((r) => r.id)];
      store.deleted = [...new Set([...store.deleted, ...gone])];
      writeStore(store);
      return { ok: true, removed: gone.length };
    }
    return undefined;
  }

  const m = pathname.match(/^\/api\/social\/([a-z_]+)\/([^/]+)\/(react|reactors|comments|save|view)$/);
  if (!m) return undefined;
  const kind = m[1] as SocialKind;
  if (!KINDS.has(kind)) throw new DemoRefusal(400, 'Unknown kind', { messageEl: 'Άγνωστο είδος.' });
  const id = decodeURIComponent(m[2]);
  const key = keyOf(kind, id);
  const summary = summaryOf(kind, id, ctx, store);
  if (!summary) throw new DemoRefusal(404, 'Not found', { messageEl: 'Δεν βρέθηκε.' });

  switch (m[3]) {
    case 'react': {
      if (kind === 'post') {
        ctx.togglePost(id, 'like');
        const after = ctx.post(id);
        return { reacted: Boolean(after?.isLiked), reactions: after?.likes ?? 0, word: summary.word };
      }
      store.reacted[key] = !(store.reacted[key] ?? false);
      writeStore(store);
      const after = summaryOf(kind, id, ctx, store) as SocialSummary;
      return { reacted: after.reacted, reactions: after.reactions, word: after.word };
    }
    case 'reactors': {
      const people = REACTOR_ORDER.slice(0, Math.max(0, summary.reactions - (summary.reacted ? 1 : 0)));
      return { people: summary.reacted ? [ME, ...people] : people, total: summary.reactions };
    }
    case 'save': {
      if (kind === 'post') {
        ctx.togglePost(id, 'bookmark');
        return { saved: Boolean(ctx.post(id)?.isBookmarked) };
      }
      const on = !(store.saved[key]?.on ?? false);
      store.saved[key] = { on, at: new Date().toISOString() };
      writeStore(store);
      return { saved: on };
    }
    case 'view':
      if (!summary.mine && !store.viewed.includes(key)) {
        store.viewed = [...store.viewed, key];
        writeStore(store);
      }
      return { ok: true, counted: !summary.mine };
    case 'comments': {
      if (method === 'POST') {
        const content = readContent(body);
        const list = thread(kind, id, ctx, store);
        let parentId = typeof body.parentId === 'string' && body.parentId ? body.parentId : null;
        if (parentId) {
          const top = list.find((x) => x.id === parentId || x.replies.some((r) => r.id === parentId));
          if (!top) throw new DemoRefusal(404, 'Comment not found', { messageEl: 'Το σχόλιο δεν βρέθηκε.' });
          parentId = top.id;
        }
        const comment: SocialComment = {
          id: `demo-social-${Date.now()}`,
          parentId,
          author: ME,
          content,
          createdAt: new Date().toISOString(),
          editedAt: null,
          likes: 0,
          liked: false,
          hidden: false,
          mine: true,
          replies: [],
        };
        store.added[key] = [...(store.added[key] ?? []), comment];
        writeStore(store);
        return { comment };
      }
      const moderator = summary.mine;
      const comments = visibleFor(thread(kind, id, ctx, store), moderator);
      const answer: SocialThread = {
        comments,
        total: summary.comments,
        hasMore: false,
        word: summary.commentWord,
        canModerate: moderator,
        canWrite: true,
      };
      return answer;
    }
    default:
      return undefined;
  }
}

/**
 * How the session moved one post's comment count (docs §189): what the
 * reader added through the shared conversation, less what they deleted or
 * hid of the comments written before it (`legacyIds`).
 */
export function demoSocialPostDelta(postId: string, legacyIds: readonly string[]): number {
  const store = readStore();
  const gone = (id: string) => store.deleted.includes(id) || Boolean(store.hidden[id]);
  const added = (store.added[keyOf('post', postId)] ?? []).filter((x) => !gone(x.id) && !(x.parentId && gone(x.parentId))).length;
  return added - legacyIds.filter(gone).length;
}
