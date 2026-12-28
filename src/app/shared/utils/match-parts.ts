/** One run of a label: matched by the search, or plain. */
export interface MatchPart {
  readonly text: string;
  readonly match: boolean;
}

/**
 * Lower-cases and drops accents one character at a time, so "pena" finds
 * "Peña" (as PrimeNG's filter does) and positions still line up with the text.
 */
function fold(text: string): string {
  return text
    .split('')
    .map((char) => {
      const folded = char.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
      return folded.length === 1 ? folded : char;
    })
    .join('');
}

/**
 * Splits a label into matched and plain runs for a search. The whole phrase is
 * marked when it appears; otherwise each word is, because the server matches
 * "santos maria" against "Maria Santos" word by word.
 */
export function matchParts(text: string, query: string | null | undefined): MatchPart[] {
  if (!text) return [];
  const phrase = fold((query ?? '').trim());
  if (!phrase) return [{ text, match: false }];

  const haystack = fold(text);
  const needles = haystack.includes(phrase) ? [phrase] : phrase.split(/\s+/);
  const marked = new Array<boolean>(text.length).fill(false);
  for (const needle of needles) {
    for (let at = haystack.indexOf(needle); at !== -1; at = haystack.indexOf(needle, at + needle.length)) {
      marked.fill(true, at, at + needle.length);
    }
  }

  const parts: MatchPart[] = [];
  for (let start = 0; start < text.length; ) {
    let end = start + 1;
    while (end < text.length && marked[end] === marked[start]) end++;
    parts.push({ text: text.slice(start, end), match: marked[start] });
    start = end;
  }
  return parts;
}
