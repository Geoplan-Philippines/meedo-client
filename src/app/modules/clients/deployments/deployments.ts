import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { finalize, map, of, switchMap } from 'rxjs';

import { ButtonModule } from 'primeng/button';
import { TableModule } from 'primeng/table';
import { ToastModule } from 'primeng/toast';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { MessageService } from 'primeng/api';

import { Deployment, DeploymentDetail } from '../../../core/deployments/deployment.model';
import { DeploymentsService } from '../../../core/deployments/deployments.service';
import { injectListState } from '../../../shared/data/url-list-state';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { PageLayout } from '../../../shared/ui/page-layout/page-layout';
import { apiErrorMessage } from '../../../shared/utils/api-error.utils';
import { ClientTabs } from '../client-tabs/client-tabs';
import { WorkspaceService } from '../services/workspace.service';
import { WorkspaceBreadcrumb } from '../workspace-breadcrumb/workspace-breadcrumb';
import { DeploymentDrawer } from './deployment-drawer/deployment-drawer';
import { DeploymentFormDialog } from './deployment-form-dialog/deployment-form-dialog';
import {
  DEPLOYMENT_STATUS_LABELS,
  DEPLOYMENT_STATUS_TONE,
  DeploymentStatus,
  deploymentStatus,
  formatDateRange,
  todayKey,
} from './deployment-dates';

interface DeploymentRow extends Deployment {
  status: DeploymentStatus;
  dates: string;
}

/**
 * A client's deployments: contracts to supply people for a period. Owners and
 * admins add them, set who is deployed and when, and archive them when done.
 */
@Component({
  selector: 'app-client-deployments',
  imports: [
    PageLayout,
    WorkspaceBreadcrumb,
    ClientTabs,
    EmptyState,
    TableModule,
    ButtonModule,
    ToggleSwitchModule,
    ToastModule,
    FormsModule,
    DeploymentFormDialog,
    DeploymentDrawer,
  ],
  providers: [MessageService],
  templateUrl: './deployments.html',
  styleUrl: './deployments.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClientDeployments {
  private readonly route = inject(ActivatedRoute);
  private readonly deploymentsService = inject(DeploymentsService);
  private readonly workspace = inject(WorkspaceService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly clientId = toSignal(this.route.paramMap.pipe(map((params) => params.get('clientId') ?? '')), {
    initialValue: this.route.snapshot.paramMap.get('clientId') ?? '',
  });
  readonly client = toSignal(
    toObservable(this.clientId).pipe(switchMap((id) => (id ? this.workspace.client(id) : of(null)))),
    { initialValue: null },
  );

  /** "Show archived" and the open deployment live in the URL. */
  readonly list = injectListState({ filters: { includeArchived: false as boolean, deployment: '' } });


  readonly deployments = signal<Deployment[]>([]);
  readonly isLoading = signal(false);
  readonly createVisible = signal(false);

  readonly rows = computed<DeploymentRow[]>(() => {
    const today = todayKey();
    return this.deployments().map((deployment) => ({
      ...deployment,
      status: deploymentStatus(deployment, today),
      dates: formatDateRange(deployment.startDate, deployment.endDate),
    }));
  });

  readonly openDeploymentId = computed(() => this.list.filters().deployment || null);

  private requestId = 0;

  constructor() {
    effect(() => {
      const clientId = this.clientId();
      const includeArchived = this.list.filters().includeArchived;
      untracked(() => this.load(clientId, includeArchived));
    });
  }

  statusLabel(status: DeploymentStatus): string {
    return DEPLOYMENT_STATUS_LABELS[status];
  }

  statusClass(status: DeploymentStatus): string {
    return DEPLOYMENT_STATUS_TONE[status];
  }

  setIncludeArchived(value: boolean): void {
    this.list.setFilter('includeArchived', value);
  }

  openDeployment(deployment: Deployment): void {
    this.list.setFilter('deployment', deployment.id);
  }

  closeDeployment(): void {
    this.list.setFilter('deployment', '');
  }

  onCreated(detail: DeploymentDetail): void {
    this.messageService.add({ severity: 'success', summary: 'Deployment added', detail: 'Now deploy people to it.' });
    this.upsert(detail);
    this.list.setFilter('deployment', detail.id);
  }

  /** Keep the row in step with the drawer; an archived one leaves the list unless archived ones are shown. */
  onChanged(detail: DeploymentDetail): void {
    this.upsert(detail);
  }

  private upsert(detail: DeploymentDetail): void {
    const { members: _members, ...deployment } = detail;
    const hidden = deployment.isArchived && !this.list.filters().includeArchived;
    this.deployments.update((rows) => {
      const others = rows.filter((row) => row.id !== deployment.id);
      const next = hidden ? others : [deployment, ...others];
      return next.sort(
        (a, b) =>
          Number(a.isArchived) - Number(b.isArchived) || b.startDate.localeCompare(a.startDate) || a.name.localeCompare(b.name),
      );
    });
  }

  private load(clientId: string, includeArchived: boolean): void {
    const requestId = ++this.requestId;
    if (!clientId) return;
    this.isLoading.set(true);
    this.deploymentsService
      .getDeployments({ clientId, includeArchived })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (requestId === this.requestId) this.isLoading.set(false);
        }),
      )
      .subscribe({
        next: (deployments) => {
          if (requestId === this.requestId) this.deployments.set(deployments);
        },
        error: (err: unknown) => {
          if (requestId !== this.requestId) return;
          this.deployments.set([]);
          this.messageService.add({
            severity: 'error',
            summary: 'Deployments not loaded',
            detail: apiErrorMessage(err, 'Try again.'),
          });
        },
      });
  }
}
