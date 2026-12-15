import { CommentMention } from '../models/ticket-comment.model';

/**
 * Mentions are stored inline in a comment body as `@[Label](userId)`. The
 * label is the name when the comment was saved; the current name comes from
 * the comment's mention rows, so a rename never breaks an old mention.
 */
export const MAX_MENTIONS_PER_COMMENT = 20;
const MENTION_LABEL_MAX_LENGTH = 100;
/** One stored mention: label in group 1, user id in group 2. Use with matchAll or replace only. */
export const MENTION_TOKEN = /@\[([^[\]\r\n]{1,100})\]\(([A-Za-z0-9_-]{1,64})\)/g;

export type CommentSegment =
  | { kind: 'text'; text: string }
  | { kind: 'mention'; userId: string; name: string };

/** A label that can't break out of its token: no brackets or line breaks, bounded, never empty. */
export function sanitizeMentionLabel(label: string): string {
  return label.replace(/[[\]\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MENTION_LABEL_MAX_LENGTH).trim() || 'user';
}

/** The token for one mention. */
export function mentionToken(label: string, userId: string): string {
  return `@[${sanitizeMentionLabel(label)}](${userId})`;
}

/** Each mentioned user id once, in order of first appearance. */
export function extractMentionUserIds(body: string): string[] {
  return [...new Set([...body.matchAll(MENTION_TOKEN)].map((match) => match[2]))];
}

/** A person's name for display: their name, else their email. */
export function mentionDisplayName(user: CommentMention['user']): string | null {
  return user?.name?.trim() || user?.email || null;
}

/** The body with each mention's label set to the person's current name, for editing. */
export function relabelMentions(body: string, mentions: readonly CommentMention[] = []): string {
  const names = currentNames(mentions);
  return body.replace(MENTION_TOKEN, (token, _label: string, userId: string) => {
    const name = names.get(userId);
    return name ? mentionToken(name, userId) : token;
  });
}

function currentNames(mentions: readonly CommentMention[]): Map<string, string> {
  return new Map(mentions.flatMap((mention) => {
    const name = mentionDisplayName(mention.user);
    return name ? [[mention.userId, name] as const] : [];
  }));
}

/** Splits a body into text runs and mentions named with each person's current name. */
export function commentSegments(body: string, mentions: readonly CommentMention[] = []): CommentSegment[] {
  const names = currentNames(mentions);
  const segments: CommentSegment[] = [];
  let last = 0;
  for (const match of body.matchAll(MENTION_TOKEN)) {
    const index = match.index ?? 0;
    if (index > last) segments.push({ kind: 'text', text: body.slice(last, index) });
    segments.push({ kind: 'mention', userId: match[2], name: names.get(match[2]) ?? match[1] });
    last = index + match[0].length;
  }
  if (last < body.length) segments.push({ kind: 'text', text: body.slice(last) });
  return segments;
}

/** The body as people read it: `@Name` for each mention. */
export function mentionsToPlainText(body: string, mentions: readonly CommentMention[] = []): string {
  return commentSegments(body, mentions).map((segment) => (segment.kind === 'text' ? segment.text : `@${segment.name}`)).join('');
}
