/**
 * Category title prefixes, mirrored from the server so the dialogs can preview
 * the saved title. The server applies the prefix; these only predict it.
 */

/** 2–10 uppercase letters or digits, stored without brackets. */
export const TITLE_PREFIX_PATTERN = /^[A-Z0-9]{2,10}$/;
export const TITLE_PREFIX_MAX_LENGTH = 10;
/** A first word up to this long is suggested whole (FEATURE); longer ones are cut. */
const WHOLE_WORD_MAX_LENGTH = 8;
const CUT_WORD_LENGTH = 6;

const LEADING_TAG = /^\[\s*([A-Za-z0-9]{2,10})\s*\]\s*/;

/** Trims, drops surrounding brackets and uppercases; blank becomes null. */
export function normalizeTitlePrefix(value: string | null | undefined): string | null {
  const cleaned = (value ?? '').trim().replace(/^\[\s*/, '').replace(/\s*\]$/, '').trim().toUpperCase();
  return cleaned || null;
}

/** Removes any leading `[TAG]` whose tag is one of `removable` (case-insensitive), repeatedly. */
export function stripTitlePrefixes(title: string, removable: readonly string[]): string {
  const known = new Set(removable.map((prefix) => prefix.toUpperCase()));
  let rest = title.trim();
  for (let match = LEADING_TAG.exec(rest); match && known.has(match[1].toUpperCase()); match = LEADING_TAG.exec(rest)) {
    rest = rest.slice(match[0].length);
  }
  return rest;
}

/** The title with exactly one `[PREFIX]`, after removing any known prefix it already had. */
export function applyTitlePrefix(title: string, prefix: string | null | undefined, removable: readonly string[] = []): string {
  const rest = stripTitlePrefixes(title, prefix ? [...removable, prefix] : removable);
  if (!prefix) return rest || title.trim();
  return rest ? `[${prefix}] ${rest}` : `[${prefix}]`;
}

/**
 * A prefix suggested from a category name: its first word, uppercased, cut to
 * six characters when longer than eight (Improvement → IMPROV, Bug Fix → BUG).
 * Falls back to the joined words when the first word is a single character.
 */
export function suggestTitlePrefix(name: string): string {
  const words = name.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
  const first = words[0] ?? '';
  const base = first.length >= 2 ? first : words.join('');
  if (base.length < 2) return '';
  return base.length <= WHOLE_WORD_MAX_LENGTH ? base : base.slice(0, CUT_WORD_LENGTH);
}

/** What the server knows about a ticket's prefix before its category changes. */
export interface CategoryRetitle {
  /** The prefix the server last put on the title. */
  appliedTitlePrefix?: string | null;
  /** The current category's prefix. */
  previousPrefix?: string | null;
  /** The new category's prefix; null removes the old one. */
  nextPrefix: string | null;
  /** Every prefix in the organization; all of them are cleared when a new prefix goes on. */
  organizationPrefixes: readonly string[];
}

/** The title the server will save when a ticket moves to another category. */
export function retitleForCategory(title: string, change: CategoryRetitle): string {
  const previous = [change.appliedTitlePrefix, change.previousPrefix].filter((prefix): prefix is string => !!prefix);
  const removable = change.nextPrefix ? [...previous, ...change.organizationPrefixes] : previous;
  return applyTitlePrefix(title, change.nextPrefix, removable);
}
