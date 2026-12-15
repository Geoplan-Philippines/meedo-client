/**
 * Draft storage helpers with no Angular dependencies, so sign-out can clear a
 * user's drafts without injecting the draft store.
 */
/** Bump the version when a stored draft shape changes incompatibly; old drafts are then ignored. */
export const DRAFT_KEY_PREFIX = 'meedo:draft:v1:';
/** Drafts older than this are dropped instead of restored. */
export const DRAFT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Typing pauses this long before a draft is written. */
export const DRAFT_SAVE_DELAY_MS = 400;

export interface StoredDraft<T> {
  savedAt: number;
  value: T;
}

/** The storage key for one draft. User and organization are both part of it, so drafts never cross accounts. */
export function draftStorageKey(userId: string, organizationId: string, name: string): string {
  return `${DRAFT_KEY_PREFIX}${encodeURIComponent(userId)}:${encodeURIComponent(organizationId)}:${name}`;
}

/** Removes every draft `userId` saved in this browser, in any organization. Runs on sign-out. */
export function clearUserDrafts(userId: string, storage: Storage | null = browserStorage()): void {
  if (!storage) return;
  const own = `${DRAFT_KEY_PREFIX}${encodeURIComponent(userId)}:`;
  for (const key of draftKeys(storage)) if (key.startsWith(own)) storage.removeItem(key);
}

/** Removes drafts past their TTL, and unreadable ones, for every user. */
export function pruneExpiredDrafts(storage: Storage | null = browserStorage(), now = Date.now()): void {
  if (!storage) return;
  for (const key of draftKeys(storage)) {
    if (!parseDraft(storage.getItem(key), now)) storage.removeItem(key);
  }
}

export function browserStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function draftKeys(storage: Storage): string[] {
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (key?.startsWith(DRAFT_KEY_PREFIX)) keys.push(key);
  }
  return keys;
}

export function parseDraft<T>(raw: string | null, now: number): StoredDraft<T> | null {
  if (!raw) return null;
  try {
    const draft = JSON.parse(raw) as Partial<StoredDraft<T>> | null;
    if (!draft || typeof draft.savedAt !== 'number' || !('value' in draft)) return null;
    return now - draft.savedAt > DRAFT_TTL_MS ? null : (draft as StoredDraft<T>);
  } catch {
    return null;
  }
}
