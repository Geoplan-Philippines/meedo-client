import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { map, of, switchMap } from 'rxjs';

import { ButtonModule } from 'primeng/button';

import { AuthService } from '../../../core/auth/auth.service';
import { PageLayout } from '../../../shared/ui/page-layout/page-layout';
import { ClientTabs } from '../client-tabs/client-tabs';
import { WorkspaceService } from '../services/workspace.service';
import { WorkspaceBreadcrumb } from '../workspace-breadcrumb/workspace-breadcrumb';
import { IntakeLinksPanel } from './intake-links-panel/intake-links-panel';

/** A client's intake links: public pages where it can send tickets without an account. */
@Component({
  selector: 'app-client-intake-links',
  imports: [PageLayout, WorkspaceBreadcrumb, ClientTabs, ButtonModule, IntakeLinksPanel],
  templateUrl: './client-intake-links.html',
  styleUrl: './client-intake-links.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClientIntakeLinks {
  private readonly route = inject(ActivatedRoute);
  private readonly workspace = inject(WorkspaceService);

  readonly isAdmin = inject(AuthService).isAdmin;

  readonly clientId = toSignal(this.route.paramMap.pipe(map((params) => params.get('clientId') ?? '')), {
    initialValue: this.route.snapshot.paramMap.get('clientId') ?? '',
  });
  readonly client = toSignal(
    toObservable(this.clientId).pipe(switchMap((id) => (id ? this.workspace.client(id) : of(null)))),
    { initialValue: null },
  );
}
