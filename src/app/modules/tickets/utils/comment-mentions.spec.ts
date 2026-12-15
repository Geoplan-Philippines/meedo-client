import { CommentMention } from '../models/ticket-comment.model';
import {
  commentSegments,
  extractMentionUserIds,
  mentionToken,
  mentionsToPlainText,
  relabelMentions,
} from './comment-mentions';
import {
  activeMentionQuery,
  insertMention,
  parseMentionMarkup,
  reconcileMentionRanges,
  removeMention,
  toMentionMarkup,
} from './mention-editing';

const chester: CommentMention = { userId: 'user_123', user: { id: 'user_123', name: 'Chester L. Maligaso', email: 'chester@example.test', image: null } };

describe('comment mentions', () => {
  const body = 'noiceee @[Chester Luke Maligaso](user_123) can you check?';

  it('reads mentioned user ids once each', () => {
    expect(extractMentionUserIds(`${body} @[Ana](user-2) @[C](user_123)`)).toEqual(['user_123', 'user-2']);
    expect(extractMentionUserIds('mail me at ana@example.com')).toEqual([]);
  });

  it('renders the current name, falling back to the saved label for people without a row', () => {
    expect(commentSegments(body, [chester])).toEqual([
      { kind: 'text', text: 'noiceee ' },
      { kind: 'mention', userId: 'user_123', name: 'Chester L. Maligaso' },
      { kind: 'text', text: ' can you check?' },
    ]);
    expect(mentionsToPlainText(body)).toBe('noiceee @Chester Luke Maligaso can you check?');
  });

  it('relabels tokens with current names for editing', () => {
    expect(relabelMentions(body, [chester])).toBe('noiceee @[Chester L. Maligaso](user_123) can you check?');
  });

  it('keeps labels from breaking out of the token', () => {
    expect(mentionToken('Evil] (x)\n[name', 'u1')).toBe('@[Evil (x) name](u1)');
    expect(mentionToken('[]', 'u1')).toBe('@[user](u1)');
  });
});

describe('mention editing', () => {
  it('round-trips markup through shown text and ranges', () => {
    const markup = 'hi @[Ana Cruz](u1) and @[Ben](u2)!';
    const parsed = parseMentionMarkup(markup);
    expect(parsed.text).toBe('hi @Ana Cruz and @Ben!');
    expect(parsed.ranges.map((range) => parsed.text.slice(range.start, range.end))).toEqual(['@Ana Cruz', '@Ben']);
    expect(toMentionMarkup(parsed.text, parsed.ranges)).toBe(markup);
  });

  it('moves ranges after an edit and drops a mention whose name was edited', () => {
    const { text, ranges } = parseMentionMarkup('hi @[Ana](u1) and @[Ben](u2)');
    const typedBefore = reconcileMentionRanges(text, `Oh ${text}`, ranges);
    expect(toMentionMarkup(`Oh ${text}`, typedBefore)).toBe('Oh hi @[Ana](u1) and @[Ben](u2)');
    const brokenName = text.replace('@Ana', '@Anna');
    expect(toMentionMarkup(brokenName, reconcileMentionRanges(text, brokenName, ranges))).toBe('hi @Anna and @[Ben](u2)');
    const typedAfter = `${text} ok`;
    expect(toMentionMarkup(typedAfter, reconcileMentionRanges(text, typedAfter, ranges))).toBe('hi @[Ana](u1) and @[Ben](u2) ok');
  });

  it('finds the @ search under the caret, and ignores emails and finished mentions', () => {
    expect(activeMentionQuery('hey @che', 8, [])).toEqual({ start: 4, query: 'che' });
    expect(activeMentionQuery('@', 1, [])).toEqual({ start: 0, query: '' });
    expect(activeMentionQuery('hey @Chester Luke', 17, [])).toEqual({ start: 4, query: 'Chester Luke' });
    expect(activeMentionQuery('ana@example.com', 15, [])).toBeNull();
    expect(activeMentionQuery('hey @che\nok', 11, [])).toBeNull();
    expect(activeMentionQuery('hey @ che', 9, [])).toBeNull();
    const { text, ranges } = parseMentionMarkup('@[Ana](u1)');
    expect(activeMentionQuery(text, text.length, ranges)).toBeNull();
  });

  it('inserts a picked person with a trailing space and removes a mention whole', () => {
    const inserted = insertMention({ text: 'cc @ch please', ranges: [] }, 3, 6, { userId: 'user_123', label: 'Chester' });
    expect(inserted.text).toBe('cc @Chester  please');
    expect(inserted.caret).toBe(12);
    expect(toMentionMarkup(inserted.text, inserted.ranges)).toBe('cc @[Chester](user_123)  please');
    const removed = removeMention(inserted, inserted.ranges[0]);
    expect(removed.text).toBe('cc   please');
    expect(removed.caret).toBe(3);
    expect(removed.ranges).toEqual([]);
  });
});
