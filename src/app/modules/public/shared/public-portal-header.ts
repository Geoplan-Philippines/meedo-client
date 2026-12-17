import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';

import { PublicOrganization } from '../services/public-ticketing.service';

/** Who the client is talking to. Page actions (Refresh) project to the right. */
@Component({
  selector: 'app-public-portal-header',
  template: `
    <header class="bar">
      <div class="inner">
        @if (logoUrl(); as url) {
          <img class="logo" [src]="url" alt="" (error)="logoUrl.set(null)" />
        } @else {
          <span class="mark" aria-hidden="true">{{ initials() }}</span>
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
    .logo, .mark {
      flex-shrink: 0;
      height: 2.25rem;
      border-radius: var(--radius);
    }
    .logo {
      width: auto;
      max-width: 7.5rem;
      object-fit: contain;
    }
    .mark {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 2.25rem;
      font-size: 0.8125rem;
      font-weight: 600;
      color: var(--primary-foreground);
      background: var(--primary);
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
  readonly initials = computed(() =>
    this.organization().name.trim().split(/\s+/).slice(0, 2).map((word) => [...word][0] ?? '').join('').toUpperCase(),
  );
  readonly context = computed(() => [...new Set([this.clientName(), this.label()])].filter(Boolean).join(' · '));
}
