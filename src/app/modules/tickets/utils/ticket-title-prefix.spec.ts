import {
  TITLE_PREFIX_PATTERN,
  applyTitlePrefix,
  normalizeTitlePrefix,
  retitleForCategory,
  stripTitlePrefixes,
  suggestTitlePrefix,
} from './ticket-title-prefix';

describe('ticket title prefixes', () => {
  it.each([
    ['Improvement', 'IMPROV'],
    ['Bug Fix', 'BUG'],
    ['Feature request', 'FEATURE'],
    ['QA', 'QA'],
    ['A/B test', 'ABTEST'],
    ['  documentation  ', 'DOCUME'],
    ['x', ''],
    ['', ''],
  ])('suggests a prefix for %p: %p', (name, expected) => {
    expect(suggestTitlePrefix(name)).toBe(expected);
    if (expected) expect(TITLE_PREFIX_PATTERN.test(expected)).toBe(true);
  });

  it('normalizes typed prefixes like the server', () => {
    expect(normalizeTitlePrefix(' [bug] ')).toBe('BUG');
    expect(normalizeTitlePrefix('   ')).toBeNull();
    expect(normalizeTitlePrefix(null)).toBeNull();
  });

  it('adds, keeps, swaps and removes without stacking', () => {
    expect(applyTitlePrefix('Login fails', 'BUG')).toBe('[BUG] Login fails');
    expect(applyTitlePrefix('[bug] Login fails', 'BUG')).toBe('[BUG] Login fails');
    expect(applyTitlePrefix('[BUG] Login fails', 'IMPROV', ['BUG'])).toBe('[IMPROV] Login fails');
    expect(applyTitlePrefix('[BUG] [IMPROV] Login fails', 'IMPROV', ['BUG'])).toBe('[IMPROV] Login fails');
    expect(applyTitlePrefix('[BUG] Login fails', null, ['BUG'])).toBe('Login fails');
    expect(applyTitlePrefix('[WIP] Login fails', 'BUG')).toBe('[BUG] [WIP] Login fails');
    expect(stripTitlePrefixes('Fix [BUG] later', ['BUG'])).toBe('Fix [BUG] later');
  });

  describe('retitleForCategory', () => {
    const organizationPrefixes = ['BUG', 'IMPROV', 'OPS'];

    it('swaps to the new category prefix', () => {
      expect(retitleForCategory('[BUG] Login fails', { appliedTitlePrefix: 'BUG', previousPrefix: 'BUG', nextPrefix: 'IMPROV', organizationPrefixes }))
        .toBe('[IMPROV] Login fails');
    });

    it('removes the prefix the server applied even after that category renamed its prefix', () => {
      expect(retitleForCategory('[BUG] Login fails', { appliedTitlePrefix: 'BUG', previousPrefix: 'DEFECT', nextPrefix: null, organizationPrefixes }))
        .toBe('Login fails');
    });

    it('keeps a user tag when moving to a category without a prefix', () => {
      expect(retitleForCategory('[WIP] Login fails', { appliedTitlePrefix: null, previousPrefix: null, nextPrefix: null, organizationPrefixes }))
        .toBe('[WIP] Login fails');
    });
  });
});
