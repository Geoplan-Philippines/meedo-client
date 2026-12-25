import { AVATAR_COLORS, avatarColor, avatarInitials, avatarSeed, resolvePortraitUrl } from './avatar.utils';

describe('avatar utils', () => {
  it('goes by the name, and by the email only without one', () => {
    expect(avatarSeed({ name: ' Ana Cruz ', email: 'ana@example.com' })).toBe('Ana Cruz');
    expect(avatarSeed({ name: '  ', email: 'ana@example.com' })).toBe('ana@example.com');
    expect(avatarSeed({})).toBe('');
  });

  it('gives the same name the same colour, however it is cased or spaced', () => {
    expect(avatarColor('Ana Cruz')).toBe(avatarColor('  ana   CRUZ '));
    expect(avatarColor('')).toMatch(/^var\(--avatar-[a-z]+\)$/);
  });

  it('uses every colour of the palette', () => {
    const names = Array.from({ length: 200 }, (_, i) => `Person ${i}`);
    expect(new Set(names.map(avatarColor)).size).toBe(AVATAR_COLORS.length);
  });

  it.each([
    ['Ana Cruz', 'AC'],
    ['Juan Miguel dela Cruz', 'JC'],
    ['Madonna', 'MA'],
    ['ana@example.com', 'AN'],
    ['Ana (Contractor)', 'AC'],
    ['ñino élan', 'ÑÉ'],
    ['X', 'X'],
    ['', '?'],
    ['🎉', '?'],
  ])('shortens %j to %j', (seed, initials) => {
    expect(avatarInitials(seed)).toBe(initials);
  });

  it('can shorten to a single letter', () => {
    expect(avatarInitials('Ana Cruz', 1)).toBe('A');
  });

  it('keeps the placeholder for portraits only', () => {
    expect(resolvePortraitUrl(' /ana.jpg ')).toBe('/ana.jpg');
    expect(resolvePortraitUrl(null)).toBe('/avatars/default-avatar.svg');
  });
});
