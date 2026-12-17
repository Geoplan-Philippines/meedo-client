import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { Subject, catchError, of, switchMap, tap } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { EmptyState } from '../../shared/ui/empty-state/empty-state';
import { PageLayout } from '../../shared/ui/page-layout/page-layout';
import { ListPaginator } from '../../shared/ui/list-paginator/list-paginator';
import { injectListState } from '../../shared/data/url-list-state';
import { NotificationsSocketService } from '../../core/notifications/notifications-socket.service';
import { AppNotification } from '../../core/notifications/notification.model';
import { notificationRoute } from '../../core/notifications/notification-route';

@Component({
  selector: 'app-notifications-page',
  imports: [ButtonModule, DatePipe, EmptyState, ListPaginator, MessageModule, PageLayout, SkeletonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page class="ds-touch" heading="All notifications">
      <button
        pageActions
        pButton
        type="button"
        severity="secondary"
        [outlined]="true"
        icon="pi pi-check"
        label="Mark all read"
        (click)="markAll()"
      ></button>
      <label pageToolbar class="ds-toggle unread-only">
        <input type="checkbox" [checked]="unreadOnly()" (change)="toggleUnread()" />
        Unread only
      </label>

      @if (error()) {
        <p-message severity="error" styleClass="ds-message">
          <span>{{ error() }}</span>
          <button pButton type="button" severity="danger" [text]="true" size="small" label="Retry" (click)="load()"></button>
        </p-message>
      }

      @if (items().length) {
        <ul class="ds-rows" aria-label="Notifications" [attr.aria-busy]="loading()">
          @for (item of items(); track item.id) {
            <li>
              <button
                type="button"
                class="ds-row-btn item"
                [class.unread]="!item.readAt"
                [disabled]="!route(item)"
                (click)="visit(item)"
              >
                <span class="ds-row-top">
                  <span class="ds-row-title">{{ item.title }}</span>
                  @if (item.createdAt) {
                    <time class="item-time ds-mono" [attr.datetime]="item.createdAt">{{ item.createdAt | date: 'MMM d, h:mm a' }}</time>
                  }
                </span>
                <span class="item-body">{{ item.body }}</span>
                <span class="ds-row-meta">
                  @if (!item.readAt) {
                    <span class="ds-dot item-dot" aria-hidden="true"></span>
                  }
                  {{ item.readAt ? 'Read' : 'Unread' }}
                </span>
              </button>
            </li>
          }
        </ul>
      } @else if (loading()) {
        <div class="ds-table-skeleton" role="status">
          <span class="ds-sr-only">Loading notifications…</span>
          @for (row of [1, 2, 3, 4]; track row) {
            <div class="skeleton-row">
              <p-skeleton width="12rem" height="0.75rem" />
              <p-skeleton width="6rem" height="0.75rem" />
            </div>
          }
        </div>
      } @else if (!error()) {
        <app-empty-state icon="pi pi-bell" heading="No notifications found." />
      }

      <app-list-paginator
        [total]="total()"
        [page]="list.page()"
        [pageSize]="list.pageSize()"
        itemLabel="notifications"
        (pageChange)="list.onPage($event)"
      />
    </app-page>
  `,
  styles: `
    .item:disabled {
      cursor: default;
    }
    .item .ds-row-title {
      font-weight: 500;
      white-space: normal;
      overflow-wrap: anywhere;
    }
    .item.unread .ds-row-title {
      font-weight: 700;
    }
    .item .ds-row-top {
      align-items: baseline;
    }
    .item-time {
      flex-shrink: 0;
      font-size: 0.75rem;
      color: var(--text-muted);
    }
    .item-body {
      display: block;
      margin-top: 0.125rem;
      font-size: 0.875rem;
      color: var(--text-body);
      overflow-wrap: anywhere;
    }
    .item-dot {
      background: var(--primary);
    }
    .unread-only input {
      width: 1rem;
      height: 1rem;
      accent-color: var(--primary);
    }
    @media (max-width: 767.98px) {
      .unread-only {
        min-height: 2.75rem;
      }
    }
  `,
})
export class NotificationsPage {
  readonly notifications = inject(NotificationsSocketService);
  readonly route = notificationRoute;
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  private readonly refresh = new Subject<void>();
  /** Page, page size and "Unread only" live in the URL. */
  readonly list = injectListState({ pageSize: 20, filters: { unread: false as boolean } });
  readonly items = signal<AppNotification[]>([]);
  readonly total = signal(0);
  readonly page = this.list.page;
  readonly loading = signal(false);
  readonly error = signal('');
  readonly unreadOnly = computed(() => this.list.filters().unread);
  constructor() {
    effect(() => {
      this.list.query();
      untracked(() => this.load());
    });
    this.refresh
      .pipe(
        tap(() => {
          this.loading.set(true);
          this.error.set('');
        }),
        switchMap(() =>
          this.notifications.list(this.page(), this.unreadOnly(), this.list.pageSize()).pipe(
            catchError(() => {
              this.error.set('Could not load notifications.');
              return of(null);
            }),
          ),
        ),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe((result) => {
        this.loading.set(false);
        if (result) {
          this.items.set(result.data);
          this.total.set(result.meta.total);
        }
      });
    this.notifications.incoming
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe((item) => {
        if (this.page() === 1)
          this.items.update((items) =>
            [item, ...items.filter((row) => row.id !== item.id)].slice(0, this.list.pageSize()),
          );
      });
    this.notifications.reads
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe((id) =>
        this.items.update((items) =>
          items
            .map((item) =>
              !id || id === item.id
                ? { ...item, readAt: item.readAt ?? new Date().toISOString() }
                : item,
            )
            .filter((item) => !this.unreadOnly() || !item.readAt),
        ),
      );
  }
  load() {
    this.refresh.next();
  }
  toggleUnread() {
    this.list.setFilter('unread', !this.unreadOnly());
  }
  markAll() {
    this.notifications
      .readAll()
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: () => this.load(),
        error: () => this.error.set('Could not mark notifications read.'),
      });
  }
  visit(item: AppNotification) {
    const commands = this.route(item);
    if (!commands) return;
    this.notifications
      .read(item.id)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: () => {
          void this.router.navigate(commands);
        },
        error: () => this.error.set('Could not open notification.'),
      });
  }
}
