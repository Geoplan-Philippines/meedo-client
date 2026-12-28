import { normalizeLinkHref } from './link-href';

describe('normalizeLinkHref', () => {
  it.each([
    ['example.com', 'https://example.com'],
    [' https://example.com/a?b=1#c ', 'https://example.com/a?b=1#c'],
    ['http://intranet/wiki', 'http://intranet/wiki'],
    ['localhost:4200/tickets', 'https://localhost:4200/tickets'],
    ['me@example.com', 'mailto:me@example.com'],
    ['mailto:me@example.com', 'mailto:me@example.com'],
  ])('reads %j as %j', (typed, href) => expect(normalizeLinkHref(typed)).toBe(href));

  it.each(['', 'notes', 'two words', 'example.com/a b', 'javascript:alert(1)', 'java\tscript:alert(1)', 'data:text/html,x', 'https://'])(
    'refuses %j',
    (typed) => expect(normalizeLinkHref(typed)).toBeNull(),
  );
});
