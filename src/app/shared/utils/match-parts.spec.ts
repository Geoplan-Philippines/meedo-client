import { matchParts } from './match-parts';

const bold = (text: string, query: string | null | undefined) =>
  matchParts(text, query).map((part) => (part.match ? `[${part.text}]` : part.text)).join('');

describe('matchParts', () => {
  it('marks every occurrence, ignoring case and surrounding spaces', () => {
    expect(bold('Maria Santos', 'mar')).toBe('[Mar]ia Santos');
    expect(bold('Banana', ' AN ')).toBe('B[anan]a');
  });

  it('returns the text unmarked without a query or a match', () => {
    expect(matchParts('Maria', '')).toEqual([{ text: 'Maria', match: false }]);
    expect(matchParts('Maria', null)).toEqual([{ text: 'Maria', match: false }]);
    expect(bold('Maria', 'xyz')).toBe('Maria');
    expect(matchParts('', 'a')).toEqual([]);
  });

  it('ignores accents without shifting the marked run', () => {
    expect(bold('José Peña Cruz', 'pena')).toBe('José [Peña] Cruz');
    expect(bold('Jose Pena', 'peñ')).toBe('Jose [Pen]a');
  });

  it('marks words one by one when the phrase itself is not in the text', () => {
    expect(bold('Maria Santos', 'santos mar')).toBe('[Mar]ia [Santos]');
  });

  it('treats markup and pattern characters as plain text', () => {
    expect(bold('<b>A.B</b> (C)', '.b')).toBe('<b>A[.B]</b> (C)');
    expect(bold('Phase (2)', '(2')).toBe('Phase [(2])');
  });
});
