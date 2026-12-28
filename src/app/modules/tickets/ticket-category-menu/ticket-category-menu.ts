import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { ButtonModule } from 'primeng/button';

import { TicketCategory } from '../models/ticket-categories.model';
import { PickerMessagePipe } from '../../../shared/pipes/picker-message';
import { MatchText } from '../../../shared/ui/match-text/match-text';
import { PickerNav } from '../../../shared/ui/picker-nav/picker-nav';

const SEARCH_MAX_LENGTH = 100;

/**
 * Category picker body for a popover: search, the list, and a "Create
 * category" action at the bottom (the main action when there are none). The
 * host decides what picking or creating does.
 */
@Component({
  selector: 'app-ticket-category-menu',
  imports: [ButtonModule, MatchText, PickerMessagePipe],
  hostDirectives: [PickerNav],
  templateUrl: './ticket-category-menu.html',
  styleUrl: './ticket-category-menu.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TicketCategoryMenu {
  readonly categories = input.required<readonly TicketCategory[]>();
  readonly selectedId = input<string | null>(null);
  /** Owners and admins may create categories; others are told to ask one. */
  readonly canCreate = input(false);
  readonly loading = input(false);

  readonly picked = output<TicketCategory>();
  /** Asks the host to open the create dialog, prefilled with this name ('' for none). */
  readonly createRequested = output<string>();

  readonly searchMaxLength = SEARCH_MAX_LENGTH;
  readonly search = signal('');
  readonly term = computed(() => this.search().trim());
  readonly filtered = computed(() => {
    const term = this.term().toLowerCase();
    if (!term) return this.categories();
    return this.categories().filter((category) =>
      category.name.toLowerCase().includes(term) || category.titlePrefix?.toLowerCase().includes(term.replace(/[[\]]/g, '')),
    );
  });
  readonly noMatch = computed(() => !!this.term() && this.filtered().length === 0);

  /** Clears the search; call when the popover opens. */
  reset(): void {
    this.search.set('');
  }

  onSearch(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value);
  }

  /** Enter picks the only match, or offers to create what was typed. */
  onSearchEnter(event: Event): void {
    event.preventDefault();
    const matches = this.filtered();
    if (this.term() && matches.length === 1) this.picked.emit(matches[0]);
    else if (this.noMatch() && this.canCreate()) this.requestCreate();
  }

  requestCreate(): void {
    this.createRequested.emit(this.noMatch() ? this.term() : '');
  }
}
