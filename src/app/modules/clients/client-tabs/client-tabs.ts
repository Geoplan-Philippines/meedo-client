import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

import { workspaceLinks } from '../models/workspace.model';

/**
 * Projects | Deployments links on a client's pages. Deployments are managed by
 * owners and admins, so the bar only shows for them.
 */
@Component({
  selector: 'app-client-tabs',
  imports: [RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="client-tabs" aria-label="Client pages">
      <a
        class="client-tab"
        [routerLink]="links.clientProjects(clientId())"
        routerLinkActive="client-tab--active"
        [routerLinkActiveOptions]="{ exact: true }"
        ariaCurrentWhenActive="page"
      >Projects</a>
      <a
        class="client-tab"
        [routerLink]="links.clientDeployments(clientId())"
        routerLinkActive="client-tab--active"
        ariaCurrentWhenActive="page"
      >Deployments</a>
    </nav>
  `,
  styles: `
    .client-tabs {
      display: flex;
      gap: 0.25rem;
      border-bottom: 1px solid var(--border);
    }

    .client-tab {
      padding: 0.625rem 1rem;
      margin-bottom: -1px;
      border-bottom: 2px solid transparent;
      font-size: 0.875rem;
      font-weight: 500;
      color: var(--text-muted);
      text-decoration: none;
    }

    .client-tab:hover {
      color: var(--text-heading);
    }

    .client-tab:focus-visible {
      outline: 2px solid var(--ring);
      outline-offset: 2px;
      border-radius: var(--radius);
    }

    .client-tab--active {
      color: var(--text-heading);
      border-bottom-color: var(--primary);
    }
  `,
})
export class ClientTabs {
  readonly clientId = input.required<string>();
  protected readonly links = workspaceLinks;
}
