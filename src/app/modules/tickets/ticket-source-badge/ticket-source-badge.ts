import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { TicketSource } from '../models/ticket.model';

/** Marks tickets a client can follow. Internal tickets show nothing. */
@Component({
  selector: 'app-ticket-source-badge',
  template: `
    @if (source() === 'EXTERNAL') {
      <span class="source-badge" title="Client ticket: the requester can follow it and reply">
        <i class="pi pi-globe" aria-hidden="true"></i>
        Client
      </span>
    }
  `,
  styles: `
    :host { display: contents; }
    .source-badge {
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
      gap: 0.25rem;
      padding: 0.125rem 0.4375rem;
      border-radius: var(--pill-radius);
      background: var(--primary-soft);
      color: var(--primary-soft-foreground);
      font-family: var(--font-body);
      font-size: 0.6875rem;
      font-weight: 600;
      line-height: 1.3;
      white-space: nowrap;
    }
    .source-badge .pi { font-size: 0.625rem; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TicketSourceBadge {
  readonly source = input<TicketSource | null>();
}
