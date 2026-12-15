import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { TableModule } from 'primeng/table';
import { TooltipModule } from 'primeng/tooltip';

import { CATEGORIES_LIST, TicketCategoriesService } from '../../tickets/services/ticket-categories.service';
import { TicketCategoryStore } from '../../tickets/services/ticket-category-store';
import { TicketCategory } from '../../tickets/models/ticket-categories.model';
import { TicketCategoryDialog } from '../../tickets/ticket-category-dialog/ticket-category-dialog';

import { PageLayout } from '../../../shared/ui/page-layout/page-layout';
import { ListPaginator } from '../../../shared/ui/list-paginator/list-paginator';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { injectListState } from '../../../shared/data/url-list-state';
import { pagedList } from '../../../shared/data/paged-list';
import { SkeletonModule } from 'primeng/skeleton';

import { MessageModule } from 'primeng/message';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';

@Component({
  selector: 'app-settings-categories',
  imports: [
    MessageModule,
    PageLayout,
    ListPaginator,
    EmptyState,
    SkeletonModule,
    RouterLink,
    DatePipe,
    TableModule,
    ButtonModule,
    DialogModule,
    InputTextModule,
    TooltipModule,
    IconFieldModule,
    InputIconModule,
    TicketCategoryDialog,
  ],
  templateUrl: './categories.html',
  styleUrl: './categories.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Categories {
  private readonly ticketCategoriesService = inject(TicketCategoriesService);
  private readonly categoryStore = inject(TicketCategoryStore);
  private readonly destroyRef = inject(DestroyRef);

  readonly list = injectListState(CATEGORIES_LIST);
  /** Reloads on any category change, including ones pushed over the websocket from other users. */
  readonly categories = pagedList({
    params: () => this.list.query(),
    load: (query) => this.ticketCategoriesService.list(query),
    refreshOn: ['lookups'],
  });
  /** Delete failures; load failures come from the list itself. */
  readonly error = signal<string | null>(null);

  readonly isDialogOpen = signal(false);
  /** The category being edited; null when creating. */
  readonly editingCategory = signal<TicketCategory | null>(null);

  readonly categoryToDelete = signal<TicketCategory | null>(null);
  readonly isDeleting = signal(false);

  constructor() {
    this.list.clampToTotal(this.categories);
  }

  load(): void {
    this.error.set(null);
    this.categories.reload();
  }

  onSearch(event: Event): void {
    this.list.setSearch((event.target as HTMLInputElement).value);
  }

  openCreate(): void {
    this.editingCategory.set(null);
    this.error.set(null);
    this.isDialogOpen.set(true);
  }

  openEdit(category: TicketCategory): void {
    this.editingCategory.set(category);
    this.error.set(null);
    this.isDialogOpen.set(true);
  }

  closeDialog(): void {
    this.isDialogOpen.set(false);
  }

  /** A new category may land on any page, so reload; an edit is patched in place. */
  onSaved(saved: TicketCategory): void {
    const editing = this.editingCategory();
    this.isDialogOpen.set(false);
    if (editing) this.categories.updateRows((rows) => rows.map((row) => (row.id === saved.id ? saved : row)));
    else this.categories.reload();
  }

  askDelete(category: TicketCategory): void {
    this.categoryToDelete.set(category);
  }

  cancelDelete(): void {
    if (this.isDeleting()) return;
    this.categoryToDelete.set(null);
  }

  confirmDelete(): void {
    const target = this.categoryToDelete();
    if (!target || this.isDeleting()) return;
    this.isDeleting.set(true);
    this.error.set(null);
    this.ticketCategoriesService
      .delete(target.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.categoryStore.remove(target.id);
          this.categories.reload();
          this.isDeleting.set(false);
          this.categoryToDelete.set(null);
        },
        error: () => {
          this.isDeleting.set(false);
          this.error.set('Couldn\'t delete the category. Try again.');
        },
      });
  }
}
