import { apiRequest } from '@/lib/api';

/**
 * The one social layer under everything the wall shows (docs §189): a
 * reaction, a conversation with replies, a save and — to its author alone —
 * how many saw it, the same for a post, a founder's update, a need, an
 * event, a programme and a group post.
 */

export type SocialKind = 'post' | 'update' | 'need' | 'event' | 'program' | 'group_post';
export type SocialSubject = { kind: SocialKind; id: string };

export const socialKey = (s: SocialSubject) => `${s.kind}:${s.id}`;

/** The one word a reaction says: «Συγχαρητήρια» on a milestone, «Μου αρέσει» elsewhere. */
export type ReactionWord = 'like' | 'congrats';
/** Under a question an answer is «Χρήσιμο»; elsewhere a comment is liked. */
export type CommentWord = 'like' | 'useful';

export type SocialSummary = {
  reactions: number;
  reacted: boolean;
  comments: number;
  saved: boolean;
  word: ReactionWord;
  commentWord: CommentWord;
  /** Only its author is told how many saw it. */
  views: number | null;
  mine: boolean;
};

export type SocialPerson = { id: string; displayName: string; avatarUrl: string | null; headline: string | null; role: string | null };

export type SocialComment = {
  id: string;
  parentId: string | null;
  author: SocialPerson;
  content: string;
  createdAt: string;
  editedAt: string | null;
  likes: number;
  liked: boolean;
  /** Hidden by the author of what it answers: seen by them and its writer, marked. */
  hidden: boolean;
  mine: boolean;
  replies: SocialComment[];
};

export type SocialThread = {
  comments: SocialComment[];
  total: number;
  hasMore: boolean;
  word: CommentWord;
  /** The reader wrote what this answers, so may hide comments. */
  canModerate: boolean;
  /** False where reading is open and answering is for members. */
  canWrite: boolean;
};

export type SavedThing = {
  kind: SocialKind;
  id: string;
  title: string;
  link: string;
  from: { name: string; avatarUrl: string | null; square: boolean };
  savedAt: string;
};

const path = (s: SocialSubject, tail: string) => `/api/social/${s.kind}/${encodeURIComponent(s.id)}/${tail}`;

export function getSocialSummary(keys: readonly string[]): Promise<{ items: Record<string, SocialSummary> }> {
  return apiRequest(`/api/social/summary?keys=${encodeURIComponent(keys.join(','))}`);
}

export function reactTo(s: SocialSubject): Promise<{ reacted: boolean; reactions: number; word: ReactionWord }> {
  return apiRequest(path(s, 'react'), { method: 'POST' });
}

export function listReactors(s: SocialSubject): Promise<{ people: SocialPerson[]; total: number }> {
  return apiRequest(path(s, 'reactors'));
}

export function listSocialComments(s: SocialSubject, after?: string): Promise<SocialThread> {
  return apiRequest(`${path(s, 'comments')}${after ? `?after=${encodeURIComponent(after)}` : ''}`);
}

export function addSocialComment(s: SocialSubject, content: string, parentId?: string | null): Promise<{ comment: SocialComment }> {
  return apiRequest(path(s, 'comments'), { method: 'POST', body: JSON.stringify(parentId ? { content, parentId } : { content }) });
}

export function editSocialComment(commentId: string, content: string): Promise<{ comment: SocialComment }> {
  return apiRequest(`/api/social/comments/${encodeURIComponent(commentId)}`, { method: 'PATCH', body: JSON.stringify({ content }) });
}

export function deleteSocialComment(commentId: string): Promise<{ ok: boolean; removed: number }> {
  return apiRequest(`/api/social/comments/${encodeURIComponent(commentId)}`, { method: 'DELETE' });
}

export function likeSocialComment(commentId: string): Promise<{ liked: boolean; likes: number }> {
  return apiRequest(`/api/social/comments/${encodeURIComponent(commentId)}/like`, { method: 'POST' });
}

export function hideSocialComment(commentId: string, hidden: boolean): Promise<{ hidden: boolean }> {
  return apiRequest(`/api/social/comments/${encodeURIComponent(commentId)}/hide`, { method: hidden ? 'POST' : 'DELETE' });
}

export function saveSubject(s: SocialSubject): Promise<{ saved: boolean }> {
  return apiRequest(path(s, 'save'), { method: 'POST' });
}

export function listSaved(): Promise<{ items: SavedThing[] }> {
  return apiRequest('/api/social/saved');
}

export function recordSocialView(s: SocialSubject): Promise<{ ok: boolean }> {
  return apiRequest(path(s, 'view'), { method: 'POST' });
}

/** Where a subject is read, for a shared link or a saved row. */
export function subjectPath(s: SocialSubject, extra: { groupId?: string | null } = {}): string {
  const e = encodeURIComponent(s.id);
  switch (s.kind) {
    case 'post': return `/feed/${e}`;
    case 'update': return `/updates?update=${e}`;
    case 'need': return `/commitments/${e}`;
    case 'event': return `/events/${e}`;
    case 'program': return `/programs/${e}`;
    case 'group_post': return extra.groupId ? `/groups/${encodeURIComponent(extra.groupId)}?post=${e}` : '/groups';
  }
}

/** The reaction's word on its button, in both languages. */
export const REACTION_COPY: Record<ReactionWord, { en: string; el: string; pressedEn: string; pressedEl: string }> = {
  like: { en: 'Like', el: 'Μου αρέσει', pressedEn: 'Liked', pressedEl: 'Σας αρέσει' },
  congrats: { en: 'Congratulate', el: 'Συγχαρητήρια', pressedEn: 'Congratulated', pressedEl: 'Δώσατε συγχαρητήρια' },
};

export const COMMENT_WORD_COPY: Record<CommentWord, { en: string; el: string }> = {
  like: { en: 'Like', el: 'Μου αρέσει' },
  useful: { en: 'Useful', el: 'Χρήσιμο' },
};

/** «47 μου αρέσει», «12 συγχαρητήρια» — the count with the kind's word. */
export function reactionCount(word: ReactionWord, n: number): { en: string; el: string } {
  if (word === 'congrats') return { en: `${n} ${n === 1 ? 'congratulation' : 'congratulations'}`, el: `${n} συγχαρητήρια` };
  return { en: `${n} ${n === 1 ? 'like' : 'likes'}`, el: `${n} μου αρέσει` };
}

/** «3 βρήκαν χρήσιμο» under an answer; «3 μου αρέσει» under a comment. */
export function commentLikeCount(word: CommentWord, n: number): { en: string; el: string } {
  if (word === 'useful') return { en: `${n} found it useful`, el: n === 1 ? '1 το βρήκε χρήσιμο' : `${n} το βρήκαν χρήσιμο` };
  return { en: `${n} ${n === 1 ? 'like' : 'likes'}`, el: `${n} μου αρέσει` };
}

export const commentCount = (n: number) => ({ en: `${n} ${n === 1 ? 'comment' : 'comments'}`, el: `${n} ${n === 1 ? 'σχόλιο' : 'σχόλια'}` });
export const shareCount = (n: number) => ({ en: `${n} ${n === 1 ? 'share' : 'shares'}`, el: `${n} ${n === 1 ? 'κοινοποίηση' : 'κοινοποιήσεις'}` });
/** To its author only (docs §194): how many readers saw it. */
export const viewCount = (n: number) => ({ en: `${n} saw it`, el: n === 1 ? '1 το είδε' : `${n} το είδαν` });
