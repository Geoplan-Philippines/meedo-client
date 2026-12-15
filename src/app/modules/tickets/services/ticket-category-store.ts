import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { ApiCache } from '../../../core/http/api-cache';
import { NotificationsSocketService } from '../../../core/notifications/notifications-socket.service';
import { TicketCategory, TicketCategoryEvent } from '../models/ticket-categories.model';
import { TicketCategoriesService } from './ticket-categories.service';

const byName = (a: TicketCategory, b: TicketCategory) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || a.id.localeCompare(b.id);

/**
 * The organization's ticket categories for every picker on screen. Writes from
 * this tab and websocket events from other tabs and users update it in place,
 * so a new or renamed category shows up everywhere without a reload.
 */
@Injectable({ providedIn: 'root' })
export class TicketCategoryStore {
  private readonly service = inject(TicketCategoriesService);
  private readonly auth = inject(AuthService);
  private readonly socket = inject(NotificationsSocketService);
  private readonly cache = inject(ApiCache);
  private readonly items = signal<TicketCategory[]>([]);
  private request?: Subscription;

  readonly categories = this.items.asReadonly();
  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly failed = signal(false);
  /** Every prefix in use, uppercase; a ticket title never keeps more than one of them. */
  readonly prefixes = computed(() => this.items().flatMap((category) => (category.titlePrefix ? [category.titlePrefix] : [])));

  constructor() {
    this.socket.categoryChanges.pipe(takeUntilDestroyed()).subscribe((event) => this.apply(event));

    // Another user or organization gets its own list.
    let identity: string | undefined;
    effect(() => {
      const next = `${this.auth.currentUser()?.id ?? ''}|${this.auth.organizationId() ?? ''}`;
      untracked(() => {
        if (identity !== undefined && identity !== next) this.reset();
        identity = next;
      });
    });

    // Events sent while the socket was down are missed; every category list catches up after it reconnects.
    let wasConnected = false;
    effect(() => {
      const connected = this.socket.connected();
      untracked(() => {
        if (connected && !wasConnected && this.loaded()) {
          this.cache.invalidate(['lookups']);
          this.refresh();
        }
        wasConnected = connected;
      });
    });
  }

  /** Loads the list unless it is already here; the socket keeps a loaded list current. */
  load(): void {
    if (!this.loaded()) this.refresh();
  }

  /** Fetches the list again (served from the response cache when it is fresh). */
  refresh(): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.failed.set(false);
    this.request = this.service.options().subscribe({
      next: (categories) => {
        this.items.set([...categories].sort(byName));
        this.loaded.set(true);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        console.error('Could not load ticket categories.', error);
        this.failed.set(true);
        this.loading.set(false);
      },
    });
  }

  find(id: string | null | undefined): TicketCategory | null {
    return id ? this.items().find((category) => category.id === id) ?? null : null;
  }

  /** Adds or replaces a category, keeping the list in name order. */
  upsert(category: TicketCategory): void {
    this.items.update((items) => [...items.filter((item) => item.id !== category.id), category].sort(byName));
  }

  remove(id: string): void {
    this.items.update((items) => items.filter((item) => item.id !== id));
  }

  private apply(event: TicketCategoryEvent): void {
    if (event.type === 'deleted') this.remove(event.id);
    else if (event.category.organizationId === this.auth.organizationId()) this.upsert(event.category);
  }

  private reset(): void {
    this.request?.unsubscribe();
    this.items.set([]);
    this.loaded.set(false);
    this.loading.set(false);
    this.failed.set(false);
  }
}
