import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { AuthService } from '../auth/auth.service';
import { DraftAutosave, DraftStore, injectDraftAutosave } from './draft-store';
import { DRAFT_SAVE_DELAY_MS, DRAFT_TTL_MS, clearUserDrafts, draftStorageKey } from './draft-storage';

@Component({ selector: 'app-draft-host', template: '' })
class DraftHost {
  readonly autosave: DraftAutosave = injectDraftAutosave();
}

describe('DraftStore', () => {
  const user = signal<{ id: string } | null>({ id: 'user-a' });
  const organizationId = signal<string | null>('org-1');
  let store: DraftStore;

  beforeEach(() => {
    localStorage.clear();
    user.set({ id: 'user-a' });
    organizationId.set('org-1');
    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useValue: { currentUser: user, organizationId } }],
    });
    store = TestBed.inject(DraftStore);
  });

  afterEach(() => vi.useRealTimers());

  it('keeps drafts apart per user and organization', () => {
    store.write('ticket-new', { title: 'Mine' });
    expect(localStorage.getItem(draftStorageKey('user-a', 'org-1', 'ticket-new'))).toContain('Mine');
    user.set({ id: 'user-b' });
    expect(store.read('ticket-new')).toBeNull();
    user.set({ id: 'user-a' });
    organizationId.set('org-2');
    expect(store.read('ticket-new')).toBeNull();
    organizationId.set('org-1');
    expect(store.read('ticket-new')).toEqual({ title: 'Mine' });
  });

  it('reads and writes nothing while signed out', () => {
    user.set(null);
    store.write('ticket-new', { title: 'Lost' });
    expect(localStorage.length).toBe(0);
    expect(store.read('ticket-new')).toBeNull();
  });

  it('drops expired and unreadable drafts', () => {
    const key = draftStorageKey('user-a', 'org-1', 'comment:t1');
    localStorage.setItem(key, JSON.stringify({ savedAt: Date.now() - DRAFT_TTL_MS - 1, value: 'old' }));
    expect(store.read('comment:t1')).toBeNull();
    expect(localStorage.getItem(key)).toBeNull();
    localStorage.setItem(key, '{not json');
    expect(store.read('comment:t1')).toBeNull();
  });

  it('survives storage that throws', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Invented quota error'); });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(() => store.write('ticket-new', { title: 'x' })).not.toThrow();
    setItem.mockRestore();
    warn.mockRestore();
  });

  it('clears only the signing-out user\'s drafts', () => {
    localStorage.setItem(draftStorageKey('user-a', 'org-1', 'ticket-new'), '{}');
    localStorage.setItem(draftStorageKey('user-a', 'org-2', 'comment:t1'), '{}');
    localStorage.setItem(draftStorageKey('user-ab', 'org-1', 'ticket-new'), '{}');
    localStorage.setItem('unrelated', 'kept');
    clearUserDrafts('user-a');
    expect(Object.keys(localStorage).sort()).toEqual([draftStorageKey('user-ab', 'org-1', 'ticket-new'), 'unrelated'].sort());
  });

  describe('autosave', () => {
    const host = () => TestBed.createComponent(DraftHost);

    it('writes once typing pauses, not on every keystroke', () => {
      vi.useFakeTimers();
      const fixture = host();
      const setItem = vi.spyOn(Storage.prototype, 'setItem');
      for (const text of ['H', 'He', 'Hel', 'Hello']) fixture.componentInstance.autosave.schedule('comment:t1', text);
      expect(setItem).not.toHaveBeenCalled();
      vi.advanceTimersByTime(DRAFT_SAVE_DELAY_MS);
      expect(setItem).toHaveBeenCalledTimes(1);
      expect(store.read('comment:t1')).toBe('Hello');
      setItem.mockRestore();
    });

    it('flushes on destroy and on page hide', () => {
      const fixture = host();
      fixture.componentInstance.autosave.schedule('comment:t1', 'before reload');
      window.dispatchEvent(new Event('pagehide'));
      expect(store.read('comment:t1')).toBe('before reload');
      fixture.componentInstance.autosave.schedule('comment:t1', 'before leaving');
      fixture.destroy();
      expect(store.read('comment:t1')).toBe('before leaving');
    });

    it('discard drops a pending save and removes the draft', () => {
      vi.useFakeTimers();
      const fixture = host();
      store.write('ticket-new', { title: 'Saved' });
      fixture.componentInstance.autosave.schedule('ticket-new', { title: 'Pending' });
      fixture.componentInstance.autosave.discard('ticket-new');
      vi.advanceTimersByTime(DRAFT_SAVE_DELAY_MS);
      expect(store.read('ticket-new')).toBeNull();
    });

    it('does not write a pending save under someone who signed in after it was typed', () => {
      const fixture = host();
      fixture.componentInstance.autosave.schedule('ticket-new', { title: 'From user A' });
      user.set({ id: 'user-b' });
      fixture.componentInstance.autosave.flush();
      expect(localStorage.length).toBe(0);
    });
  });
});
