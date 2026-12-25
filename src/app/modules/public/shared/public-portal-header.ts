import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';

import { Avatar } from '../../../shared/ui/avatar/avatar';
import { PublicOrganization } from '../services/public-ticketing.service';

/** Who the client is talking to. Page actions (Refresh) project to the right. */
@Component({
  selector: 'app-public-portal-header',
  imports: [Avatar],
  template: `
    <header class="bar">
      <div class="inner">
        @if (logoUrl(); as url) {
          <img class="logo" [src]="url" alt="" (error)="logoUrl.set(null)" />
        } @else {
          <app-avatar kind="team" [size]="40" [name]="organization().name" />
        }
        <div class="names">
          <p class="organization">{{ organization().name }}</p>
          @if (context()) {
            <p class="context">{{ context() }}</p>
          }
        </div>
        <ng-content />
      </div>
    </header>
  `,
  styles: `
    :host { display: block; }
    .bar {
      background: var(--surface);
      border-bottom: 1px solid var(--border);
    }
    .inner {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      max-width: 44rem;
      min-height: 3.5rem;
      margin: 0 auto;
      padding: 0.5rem 1rem;
    }
    /* Shaped like the 40px team avatar, but as wide as the logo needs. */
    .logo {
      flex-shrink: 0;
      height: 40px;
      border-radius: var(--card-radius);
      width: auto;
      max-width: 7.5rem;
      object-fit: contain;
    }
    .names {
      flex: 1;
      min-width: 0;
    }
    .organization, .context {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .organization {
      font-size: 0.9375rem;
      font-weight: 600;
      color: var(--text-heading);
    }
    .context {
      font-size: 0.8125rem;
      color: var(--text-muted);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PublicPortalHeader {
  readonly organization = input.required<PublicOrganization>();
  readonly clientName = input<string | null>(null);
  readonly label = input<string | null>(null);

  /** Falls back to the initials when the image can't load. */
  readonly logoUrl = linkedSignal(() => this.organization().logo);
  readonly context = computed(() => [...new Set([this.clientName(), this.label()])].filter(Boolean).join(' · '));
}
