/** Who an avatar stands for. The name drives the initials and the colour; the email only fills in when there is no name. */
export interface AvatarIdentity {
  name?: string | null;
  email?: string | null;
  image?: string | null;
}

/** People are circles; teams, departments and organizations are rounded squares. */
export type AvatarKind = 'person' | 'team';

/** Diameter in px. 24 for dense rows and stacks, 32 for lists, 40 for headers and cards, 64 for profiles. */
export type AvatarSize = 24 | 32 | 40 | 64;

export type AvatarStatus = 'online' | 'away' | 'busy' | 'offline';

/** Each one is an `--avatar-<name>` background token in styles.css, readable under `--avatar-foreground`. */
export const AVATAR_COLORS = ['blue', 'cyan', 'green', 'olive', 'amber', 'rose', 'fuchsia', 'violet'] as const;

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

/** The text that identifies someone: their name, or their email when they have none. */
export function avatarSeed({ name, email }: AvatarIdentity): string {
  return name?.trim() || email?.trim() || '';
}

/** The same person gets the same colour everywhere, however their name is cased or spaced. */
export function avatarColor(seed: string): string {
  const text = seed.trim().replace(/\s+/g, ' ').toLowerCase();
  // FNV-1a, folded so that all bits count towards the few that pick the colour.
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  }
  hash ^= hash >>> 16;
  return `var(--avatar-${AVATAR_COLORS[(hash >>> 0) % AVATAR_COLORS.length]})`;
}

/** First letters of the first and last words, or the first two letters of a single word. '?' when there are none. */
export function avatarInitials(seed: string, length: 1 | 2 = 2): string {
  const words = seed
    .normalize('NFC')
    .split(/\s+/)
    .map((word) => [...word].filter((char) => LETTER_OR_DIGIT.test(char)))
    .filter((letters) => letters.length > 0);
  if (!words.length) return '?';
  const letters = words.length > 1 ? [words[0][0], words[words.length - 1][0]] : words[0];
  return letters.slice(0, length).join('').toUpperCase();
}

const DEFAULT_PORTRAIT_URL = '/avatars/default-avatar.svg';

/** For the 4:5 portraits in the staff orientation and the org-chart tour. Everything else uses `<app-avatar>`. */
export function resolvePortraitUrl(image: string | null | undefined): string {
  return image?.trim() || DEFAULT_PORTRAIT_URL;
}
