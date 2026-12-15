import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import { ApiCache } from '../../../core/http/api-cache';
import { NotificationsSocketService } from '../../../core/notifications/notifications-socket.service';
import { TicketCategory, TicketCategoryEvent } from '../models/ticket-categories.model';
import { TicketCategoriesService } from './ticket-categories.service';
import { TicketCategoryStore } from './ticket-category-store';

const category = (id: string, name: string, titlePrefix: string | null = null): TicketCategory => ({
  id, name, titlePrefix, organizationId: 'org-1', createdAt: '', updatedAt: '',
});

describe('TicketCategoryStore', () => {
  const user = signal<{ id: string } | null>({ id: 'user-a' });
  const organizationId = signal<string | null>('org-1');
  const connected = signal(true);
  let changes: Subject<TicketCategoryEvent>;
  let options: ReturnType<typeof vi.fn>;
  let store: TicketCategoryStore;

  beforeEach(() => {
    user.set({ id: 'user-a' });
    organizationId.set('org-1');
    connected.set(true);
    changes = new Subject();
    options = vi.fn().mockReturnValue(of([category('b', 'Bug Fix', 'BUG'), category('a', 'access')]));
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { currentUser: user, organizationId } },
        { provide: NotificationsSocketService, useValue: { categoryChanges: changes, connected } },
        { provide: TicketCategoriesService, useValue: { options } },
      ],
    });
    store = TestBed.inject(TicketCategoryStore);
    TestBed.tick();
  });

  it('loads once, sorted by name, and lists the prefixes in use', () => {
    store.load();
    store.load();
    expect(options).toHaveBeenCalledTimes(1);
    expect(store.categories().map((item) => item.name)).toEqual(['access', 'Bug Fix']);
    expect(store.prefixes()).toEqual(['BUG']);
    expect(store.find('b')?.name).toBe('Bug Fix');
    expect(store.find(null)).toBeNull();
  });

  it('applies created, updated and deleted events from other users at once', () => {
    store.load();
    changes.next({ type: 'created', category: category('c', 'Improvement', 'IMPROV') });
    changes.next({ type: 'updated', category: category('b', 'Bugs', 'BUG') });
    changes.next({ type: 'deleted', id: 'a' });
    expect(store.categories().map((item) => item.name)).toEqual(['Bugs', 'Improvement']);
  });

  it('ignores an event for another organization', () => {
    store.load();
    changes.next({ type: 'created', category: { ...category('x', 'Other org'), organizationId: 'org-2' } });
    expect(store.find('x')).toBeNull();
  });

  it('starts over for another user or organization', () => {
    store.load();
    organizationId.set('org-2');
    TestBed.tick();
    expect(store.categories()).toEqual([]);
    expect(store.loaded()).toBe(false);
  });

  it('catches up after the socket reconnects', () => {
    const invalidate = vi.spyOn(TestBed.inject(ApiCache), 'invalidate');
    store.load();
    connected.set(false);
    TestBed.tick();
    connected.set(true);
    TestBed.tick();
    expect(options).toHaveBeenCalledTimes(2);
    expect(invalidate).toHaveBeenCalledWith(['lookups']);
  });

  it('reports a failed load and keeps going', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    options.mockReturnValue(throwError(() => new Error('Invented network failure')));
    store.load();
    expect(store.failed()).toBe(true);
    expect(store.loading()).toBe(false);
    error.mockRestore();
  });
});
