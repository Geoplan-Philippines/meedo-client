import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import { ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, ElementRef, afterRenderEffect, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ClientOption } from '../customers/models/client.model';
import { ClientsService } from '../customers/services/clients.service';
import { pagedSearch } from '../../../shared/data/paged-search';
import { PickerMessagePipe } from '../../../shared/pipes/picker-message';
import { MatchText } from '../../../shared/ui/match-text/match-text';

const PANEL_GAP_PX = 4;
/** The panel is as wide as the field, but never too narrow for a client name. */
const PANEL_MIN_WIDTH_PX = 280;

/** Below the field, or above it when there is no room below. */
const PANEL_POSITIONS: ConnectedPosition[] = [
  { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: PANEL_GAP_PX },
  { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -PANEL_GAP_PX },
  { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: PANEL_GAP_PX },
  { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -PANEL_GAP_PX },
];

/**
 * Client search field. The results open in an overlay on the page body, so a
 * scrolling drawer or dialog around the field cannot clip them. Focus stays in
 * the field; the arrow keys move a highlight through the results.
 */
@Component({
  selector: 'app-client-typeahead',
  imports: [CdkOverlayOrigin, CdkConnectedOverlay, MatchText, PickerMessagePipe],
  templateUrl: './client-typeahead.html',
  styleUrl: './client-typeahead.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClientTypeahead {
  private static nextId = 0;
  readonly inputId = input('client-typeahead-' + ClientTypeahead.nextId++);
  readonly label = input('Client');
  readonly placeholder = input('Search clients');
  readonly value = input<string | null>(null);
  readonly current = input<ClientOption | null>(null);
  readonly includeArchived = input(false);
  readonly valueChange = output<ClientOption | null>();

  private readonly api = inject(ClientsService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly document = inject(DOCUMENT);
  private readonly destroy = inject(DestroyRef);
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');
  private readonly overlay = viewChild(CdkConnectedOverlay);

  readonly positions = PANEL_POSITIONS;
  readonly selected = signal<ClientOption | null>(null);
  readonly open = signal(false);
  readonly panelWidth = signal(PANEL_MIN_WIDTH_PX);
  /** Server-side search over the lightweight picker rows. */
  readonly results = pagedSearch<ClientOption>({
    fetch: (query) => this.api.options({ ...query, includeArchived: this.includeArchived() }),
  });

  private readonly activeId = signal<string | null>(null);
  /** The highlighted result: the one the arrow keys reached, else the best match for what was typed. */
  readonly active = computed<ClientOption | null>(() => {
    const items = this.results.items();
    const { query, loading } = this.results.state();
    return items.find((client) => client.id === this.activeId()) ?? (query?.trim() && !loading ? (items[0] ?? null) : null);
  });

  constructor() {
    effect(() => {
      const id = this.value(); const current = this.current();
      if (!id) { this.selected.set(null); return; }
      if (this.selected()?.id === id) return;
      if (current?.id === id) { this.selected.set(current); return; }
      this.api.get(id).pipe(takeUntilDestroyed(this.destroy)).subscribe({ next: client => this.selected.set(client), error: () => this.selected.set(null) });
    });
    // The panel grows when results replace "Loading"; it may then only fit above the field.
    afterRenderEffect(() => {
      this.results.items();
      this.results.state();
      if (this.open()) this.overlay()?.overlayRef?.updatePosition();
    });
    // Scroll events do not bubble, so the capture phase is what sees the drawer scroll.
    effect((onCleanup) => {
      if (!this.open()) return;
      const follow = (event: Event) => this.followScroll(event.target);
      this.document.addEventListener('scroll', follow, { capture: true, passive: true });
      onCleanup(() => this.document.removeEventListener('scroll', follow, { capture: true }));
    });
  }

  show(): void {
    this.panelWidth.set(Math.max(this.field().nativeElement.offsetWidth, PANEL_MIN_WIDTH_PX));
    this.open.set(true);
    this.results.open();
  }

  close(): void {
    this.open.set(false);
    this.activeId.set(null);
  }

  search(event: Event): void {
    this.activeId.set(null);
    this.show();
    this.results.search((event.target as HTMLInputElement).value);
  }

  choose(client: ClientOption): void {
    this.selected.set(client);
    this.results.search('');
    this.close();
    this.valueChange.emit(client);
  }

  clear(): void {
    this.selected.set(null);
    this.valueChange.emit(null);
    this.results.search('');
    this.field().nativeElement.focus();
    this.show();
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    if (!this.open()) {
      if (event.key !== 'ArrowDown') return;
      event.preventDefault();
      this.show();
      return;
    }
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        event.preventDefault();
        this.move(event.key === 'ArrowDown' ? 1 : -1);
        break;
      case 'Enter': {
        // Never submits the form around the field while the results are open.
        event.preventDefault();
        const client = this.active();
        if (this.results.failed()) this.results.refresh();
        else if (client) this.choose(client);
        break;
      }
      case 'Escape':
        // Closes the results only, not the drawer around the field.
        event.preventDefault();
        event.stopPropagation();
        this.close();
        break;
      case 'Tab':
        this.close();
        break;
    }
  }

  onOutsideClick(event: Event): void {
    if (!this.host.contains(event.target as Node)) this.close();
  }

  optionId(client: ClientOption): string {
    return `${this.inputId()}-option-${client.id}`;
  }

  private move(step: 1 | -1): void {
    const items = this.results.items();
    if (!items.length) return;
    const active = this.active();
    const from = active ? items.indexOf(active) : -1;
    if (step === 1 && from === items.length - 1 && this.results.hasMore()) {
      this.results.loadMore();
      return;
    }
    const to = from === -1 ? (step === 1 ? 0 : items.length - 1) : (from + step + items.length) % items.length;
    this.activeId.set(items[to].id);
    // The panel can be missing (tests) or still opening; the highlight alone is enough then.
    this.document.getElementById(this.optionId(items[to]))?.scrollIntoView?.({ block: 'nearest' });
  }

  /** Keeps the results on the field while something around it scrolls, and closes them once the field is out of view. */
  private followScroll(target: EventTarget | null): void {
    if (!(target instanceof Node) || !target.contains(this.host)) return;
    if (target instanceof Element) {
      const area = target.getBoundingClientRect();
      const field = this.field().nativeElement.getBoundingClientRect();
      if (field.bottom <= area.top || field.top >= area.bottom) {
        this.close();
        return;
      }
    }
    this.overlay()?.overlayRef?.updatePosition();
  }
}
