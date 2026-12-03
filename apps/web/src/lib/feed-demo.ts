import type { FeedComment, FeedPost } from '@/lib/api';
import { demoSocialPostDelta } from '@/lib/demo/social-world';

/**
 * Posts the reader has written, kept for the session.
 *
 * The composer showed "Post published!" and published nothing — there is no
 * feed module in the API at all, so `/api/feed/*` is served only by the
 * browser's demo shim. A success toast over a post that never existed is worse
 * than a disabled composer: it tells someone their words are somewhere they
 * are not.
 *
 * This follows the convention the product already uses for a demo that writes
 * (`fundraising-demo`, `readiness-demo`): a `sessionStorage` overlay under a
 * `cfb:demo-` key, merged over whatever the feed returns. `sessionStorage`
 * rather than `localStorage` for the same reason as the others — a post that
 * survived into next week would be indistinguishable from one the platform had
 * really stored.
 */

const STORAGE_KEY = 'cfb:demo-feed';

export function readComposedPosts(): FeedPost[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Anything without the two fields the list keys and renders on is dropped
    // rather than rendered half-formed. The session's likes, saves and
    // comments read over them, as over the sample posts (docs §188).
    return parsed.filter(
      (post): post is FeedPost =>
        !!post && typeof post === 'object'
        && typeof (post as FeedPost).id === 'string'
        && typeof (post as FeedPost).content === 'string',
    ).map(withDemoReactions);
  } catch {
    return [];
  }
}

function write(posts: FeedPost[]): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(posts));
  } catch {
    /* a blocked write costs persistence, not the post appearing on screen */
  }
}

/** Newest first, the way the composer's output should read. */
export function addComposedPost(input: {
  content: string;
  type: FeedPost['type'];
  author: FeedPost['author'];
  /** Up to four pictures and a web link (docs §188). */
  images?: string[];
  link?: FeedPost['link'];
  /** Who it is for (docs §190); everyone when absent. */
  visibility?: FeedPost['visibility'];
}): FeedPost[] {
  const post: FeedPost = {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    author: input.author,
    type: input.type,
    content: input.content,
    ...(input.images?.length ? { images: input.images.slice(0, 4) } : {}),
    ...(input.link ? { link: input.link } : {}),
    ...(input.visibility && input.visibility !== 'public' ? { visibility: input.visibility } : {}),
    likes: 0,
    comments: 0,
    shares: 0,
    isLiked: false,
    isBookmarked: false,
    createdAt: new Date().toISOString(),
  };
  const next = [post, ...readComposedPosts()];
  write(next);
  return next;
}

/** The reader changes one of their kept posts (docs §190); null when it is not theirs. */
export function updateComposedPost(id: string, patch: Partial<Pick<FeedPost, 'content' | 'visibility' | 'type' | 'link' | 'images'>>): FeedPost | null {
  const posts = readComposedPosts();
  const at = posts.findIndex((p) => p.id === id);
  if (at < 0) return null;
  const before = posts[at];
  const next: FeedPost = {
    ...before,
    ...patch,
    ...(patch.content !== undefined && patch.content !== before.content ? { editedAt: new Date().toISOString() } : {}),
  };
  posts[at] = next;
  write(posts);
  try { window.dispatchEvent(new Event(DEMO_FEED_EVENT)); } catch { /* nothing listens outside a browser */ }
  return next;
}

/** The reader deletes one of their kept posts (docs §190). */
export function removeComposedPost(id: string): boolean {
  const posts = readComposedPosts();
  const next = posts.filter((p) => p.id !== id);
  if (next.length === posts.length) return false;
  write(next);
  try { window.dispatchEvent(new Event(DEMO_FEED_EVENT)); } catch { /* nothing listens outside a browser */ }
  return true;
}

export function clearComposedPosts(): FeedPost[] {
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      /* nothing to clear if it could not be written */
    }
  }
  return [];
}

/*
 * What the reader does to posts in the demo, kept for the session (docs §188):
 * likes, saves, shares, hides, comments, the members they asked to see less
 * of and the entries they said are not for them. The demo's answers read
 * these over the sample posts, so a like survives a reload the way a stored
 * one would, and the next session starts clean.
 */
/** Said on `window` when the session's store changes, so a kept post reads again. */
export const DEMO_FEED_EVENT = 'cfb:demo-feed';

const COMMENTS_KEY = 'cfb:demo-feed-comments';
const REACTIONS_KEY = 'cfb:demo-feed-reactions';
const PREFS_KEY = 'cfb:demo-feed-prefs';

type DemoReaction = { liked?: boolean; bookmarked?: boolean; bookmarkedAt?: string; hidden?: boolean; shared?: number };

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = sessionStorage.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' ? (parsed as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* a blocked write costs persistence, not the answer on screen */
  }
  try {
    window.dispatchEvent(new Event(DEMO_FEED_EVENT));
  } catch {
    /* nothing listens outside a browser */
  }
}

/** The comments the reader wrote this session under one post. */
export function readDemoComments(postId: string): FeedComment[] {
  const all = readJson<Record<string, unknown>>(COMMENTS_KEY, {});
  const list = all[postId];
  return Array.isArray(list) ? list.filter((c): c is FeedComment => !!c && typeof (c as FeedComment).id === 'string' && typeof (c as FeedComment).content === 'string') : [];
}

export function addDemoComment(comment: FeedComment): FeedComment {
  const all = readJson<Record<string, FeedComment[]>>(COMMENTS_KEY, {});
  all[comment.postId] = [...readDemoComments(comment.postId), comment];
  writeJson(COMMENTS_KEY, all);
  return comment;
}

/**
 * One reaction, toggled as the API toggles it. `base` is the post as the demo
 * serves it before this session, so a second like takes the first back.
 */
export function recordDemoReaction(
  postId: string,
  interaction: string,
  base: { isLiked: boolean; isBookmarked: boolean } | null,
): Record<string, unknown> {
  const all = readJson<Record<string, DemoReaction>>(REACTIONS_KEY, {});
  const r: DemoReaction = { ...(all[postId] ?? {}) };
  let answer: Record<string, unknown> = { ok: true };
  if (interaction === 'like') {
    r.liked = !(r.liked ?? base?.isLiked ?? false);
    answer = { ok: true, liked: r.liked };
  } else if (interaction === 'bookmark') {
    r.bookmarked = !(r.bookmarked ?? base?.isBookmarked ?? false);
    // When it was kept, for the Saved page's order (docs §190).
    r.bookmarkedAt = r.bookmarked ? new Date().toISOString() : undefined;
    answer = { ok: true, bookmarked: r.bookmarked };
  } else if (interaction === 'share') {
    r.shared = (r.shared ?? 0) + 1;
  } else if (interaction === 'hide' || interaction === 'unhide') {
    r.hidden = interaction === 'hide';
    answer = { ok: true, hidden: r.hidden };
  } else {
    return answer;
  }
  all[postId] = r;
  writeJson(REACTIONS_KEY, all);
  return answer;
}

/** A post as the session left it: its like, save, shares and comments. */
export function withDemoReactions(post: FeedPost): FeedPost {
  const r = readJson<Record<string, DemoReaction>>(REACTIONS_KEY, {})[post.id];
  const legacy = readDemoComments(post.id);
  // The shared conversation's comments count too (docs §189).
  const added = legacy.length + demoSocialPostDelta(post.id, legacy.map((c) => c.id));
  if (!r && !added) return post;
  const liked = r?.liked ?? post.isLiked;
  return {
    ...post,
    isLiked: liked,
    likes: Math.max(0, post.likes + (liked === post.isLiked ? 0 : liked ? 1 : -1)),
    isBookmarked: r?.bookmarked ?? post.isBookmarked,
    shares: post.shares + (r?.shared ?? 0),
    comments: post.comments + added,
  };
}

/** When the reader saved a post this session, if they did (docs §190). */
export function demoBookmarkedAt(postId: string): string | null {
  return readJson<Record<string, DemoReaction>>(REACTIONS_KEY, {})[postId]?.bookmarkedAt ?? null;
}

/** The posts the reader hid this session. */
export function demoHiddenPostIds(): Set<string> {
  const all = readJson<Record<string, DemoReaction>>(REACTIONS_KEY, {});
  return new Set(Object.entries(all).filter(([, r]) => r?.hidden).map(([id]) => id));
}

/** The members the reader sees less of, and the entries that are not for them. */
export function readDemoFeedSay(): { quietAuthors: string[]; dismissed: string[] } {
  const say = readJson<{ quietAuthors?: unknown; dismissed?: unknown }>(PREFS_KEY, {});
  const ids = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []);
  return { quietAuthors: ids(say.quietAuthors), dismissed: ids(say.dismissed) };
}

export function setDemoFeedSay(list: 'quietAuthors' | 'dismissed', value: string, on: boolean): { quietAuthors: string[]; dismissed: string[] } {
  const say = readDemoFeedSay();
  const rest = say[list].filter((v) => v !== value);
  const next = { ...say, [list]: on ? [...rest, value] : rest };
  writeJson(PREFS_KEY, next);
  return next;
}

/**
 * A small copy of a picture for the demo's session (docs §188): at most
 * 1280px on its long side, as a data URL, so four of them fit the session's
 * storage. Where the browser cannot scale it, the file as it is.
 */
export async function demoImageUrl(file: File): Promise<string> {
  const original = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the image'));
    reader.readAsDataURL(file);
  });
  if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') return original;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height, 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    return canvas.toDataURL('image/jpeg', 0.82);
  } catch {
    return original;
  }
}
