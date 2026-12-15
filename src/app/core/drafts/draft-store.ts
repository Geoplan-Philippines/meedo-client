import { DestroyRef, Injectable, inject } from '@angular/core';

import { AuthService } from '../auth/auth.service';
import { DRAFT_SAVE_DELAY_MS, StoredDraft, browserStorage, draftStorageKey, parseDraft, pruneExpiredDrafts } from './draft-storage';

/**
 * Unsent text kept in this browser's localStorage per user and organization:
 * a draft is only readable while the same person is signed in to the same
 * organization. Storage failures (private mode, quota) are logged and ignored,
 * since a lost draft must never break the form.
 */
@Injectable({ providedIn: 'root' })
export class DraftStore {
  private readonly auth = inject(AuthService);
  private readonly storage = browserStorage();

  constructor() {
    this.guard('prune expired drafts', () => pruneExpiredDrafts(this.storage));
  }

  /** The full key for `name` under the signed-in user and active organization, or null when signed out. */
  key(name: string): string | null {
    const userId = this.auth.currentUser()?.id;
    const organizationId = this.auth.organizationId();
    return userId && organizationId ? draftStorageKey(userId, organizationId, name) : null;
  }

  read<T>(name: string): T | null {
    const key = this.key(name);
    if (!key || !this.storage) return null;
    return this.guard('read a draft', () => {
      const draft = parseDraft<T>(this.storage!.getItem(key), Date.now());
      if (!draft) this.storage!.removeItem(key);
      return draft?.value ?? null;
    }) ?? null;
  }

  /** Saves `value`, or removes the draft when it is null. */
  write<T>(name: string, value: T | null): void {
    const key = this.key(name);
    if (key) this.writeKey(key, value);
  }

  clear(name: string): void {
    this.write(name, null);
  }

  /** Writes under a key resolved earlier, unless the user or organization has changed since. */
  writeKey<T>(key: string, value: T | null, name?: string): void {
    if (!this.storage || (name !== undefined && this.key(name) !== key)) return;
    this.guard('save a draft', () => {
      if (value === null) this.storage!.removeItem(key);
      else this.storage!.setItem(key, JSON.stringify({ savedAt: Date.now(), value } satisfies StoredDraft<T>));
    });
  }

  private guard<R>(action: string, run: () => R): R | undefined {
    try {
      return run();
    } catch (error) {
      console.warn(`Could not ${action} in browser storage.`, error);
      return undefined;
    }
  }
}

/** Debounced draft saving for one component. */
export interface DraftAutosave {
  /** Saves `value` under `name` after a short pause; null removes the draft. A newer call replaces a pending one. */
  schedule(name: string, value: unknown): void;
  /** Writes the pending save now. */
  flush(): void;
  /** Drops any pending save for `name` and removes its draft. */
  discard(name: string): void;
}

/**
 * Autosave that writes after typing pauses, and flushes when the component is
 * destroyed or the page is hidden (tab closed, reload, mobile app switch).
 * Call in an injection context.
 */
export function injectDraftAutosave(delayMs = DRAFT_SAVE_DELAY_MS): DraftAutosave {
  const store = inject(DraftStore);
  let pending: { name: string; key: string; value: unknown } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const flush = () => {
    clearTimeout(timer);
    if (!pending) return;
    const { name, key, value } = pending;
    pending = null;
    store.writeKey(key, value, name);
  };

  window.addEventListener('pagehide', flush);
  inject(DestroyRef).onDestroy(() => {
    flush();
    window.removeEventListener('pagehide', flush);
  });

  return {
    schedule(name, value) {
      const key = store.key(name);
      if (!key) return;
      if (pending && pending.key !== key) flush();
      pending = { name, key, value };
      clearTimeout(timer);
      timer = setTimeout(flush, delayMs);
    },
    flush,
    discard(name) {
      if (pending?.name === name) {
        clearTimeout(timer);
        pending = null;
      }
      store.clear(name);
    },
  };
}
