import { MENTION_TOKEN, mentionToken, sanitizeMentionLabel } from './comment-mentions';

/**
 * Editing helpers for the comment box. The box shows `@Name`; the form value
 * is the stored markup with `@[Name](userId)` tokens. A range marks where
 * each mention sits in the shown text.
 */
export interface MentionRange {
  /** Index of the `@`. */
  start: number;
  /** Index just past the name. */
  end: number;
  userId: string;
  label: string;
}

export interface MentionText {
  text: string;
  ranges: MentionRange[];
}

/** Longest run after `@` still treated as a search; names may hold spaces. */
export const MENTION_QUERY_MAX_LENGTH = 40;
/** An `@` starts a mention at the start of the text or after whitespace or an opening bracket. */
const MENTION_BOUNDARY = /[\s([{"'“‘]/;

/** Shown text and mention ranges for stored markup. */
export function parseMentionMarkup(markup: string): MentionText {
  const ranges: MentionRange[] = [];
  let text = '';
  let last = 0;
  for (const match of markup.matchAll(MENTION_TOKEN)) {
    const index = match.index ?? 0;
    text += markup.slice(last, index);
    const start = text.length;
    text += `@${match[1]}`;
    ranges.push({ start, end: text.length, userId: match[2], label: match[1] });
    last = index + match[0].length;
  }
  return { text: text + markup.slice(last), ranges };
}

/** Stored markup for shown text and its mention ranges. */
export function toMentionMarkup(text: string, ranges: readonly MentionRange[]): string {
  let markup = '';
  let last = 0;
  for (const range of [...ranges].sort((a, b) => a.start - b.start)) {
    markup += text.slice(last, range.start) + mentionToken(range.label, range.userId);
    last = range.end;
  }
  return markup + text.slice(last);
}

/**
 * Ranges after a free edit from `before` to `after`: ranges before the change
 * stay, ranges after it move, and a range the edit touched stops being a
 * mention (its text stays as typed).
 */
export function reconcileMentionRanges(before: string, after: string, ranges: readonly MentionRange[]): MentionRange[] {
  let prefix = 0;
  const shortest = Math.min(before.length, after.length);
  while (prefix < shortest && before[prefix] === after[prefix]) prefix++;
  let suffix = 0;
  while (suffix < shortest - prefix && before[before.length - 1 - suffix] === after[after.length - 1 - suffix]) suffix++;
  const changedEnd = before.length - suffix;
  const delta = after.length - before.length;
  return ranges.flatMap((range) => {
    if (range.end <= prefix) return [range];
    if (range.start >= changedEnd) return [{ ...range, start: range.start + delta, end: range.end + delta }];
    return [];
  });
}

/** The `@` search the caret is in, if any: where it starts and what follows it. */
export function activeMentionQuery(text: string, caret: number, ranges: readonly MentionRange[]): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const start = before.lastIndexOf('@');
  if (start < 0) return null;
  if (start > 0 && !MENTION_BOUNDARY.test(text[start - 1])) return null;
  if (ranges.some((range) => start >= range.start && start < range.end)) return null;
  const query = before.slice(start + 1);
  if (query.length > MENTION_QUERY_MAX_LENGTH || /[\r\n]/.test(query) || /^\s/.test(query) || /\s{2,}/.test(query)) return null;
  return { start, query };
}

/** Replaces the `@query` typed between `from` and `to` with a mention and a trailing space. */
export function insertMention(
  current: MentionText,
  from: number,
  to: number,
  person: { userId: string; label: string },
): MentionText & { caret: number } {
  const label = sanitizeMentionLabel(person.label);
  const inserted = `@${label} `;
  const text = current.text.slice(0, from) + inserted + current.text.slice(to);
  const delta = inserted.length - (to - from);
  const ranges = current.ranges
    .filter((range) => range.end <= from || range.start >= to)
    .map((range) => (range.start >= to ? { ...range, start: range.start + delta, end: range.end + delta } : range));
  ranges.push({ start: from, end: from + label.length + 1, userId: person.userId, label });
  ranges.sort((a, b) => a.start - b.start);
  return { text, ranges, caret: from + inserted.length };
}

/** Removes a whole mention, for Backspace at its end or Delete at its start. */
export function removeMention(current: MentionText, target: MentionRange): MentionText & { caret: number } {
  const length = target.end - target.start;
  return {
    text: current.text.slice(0, target.start) + current.text.slice(target.end),
    ranges: current.ranges
      .filter((range) => range !== target)
      .map((range) => (range.start >= target.end ? { ...range, start: range.start - length, end: range.end - length } : range)),
    caret: target.start,
  };
}
