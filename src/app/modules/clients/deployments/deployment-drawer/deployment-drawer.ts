import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, finalize } from 'rxjs';

import { AutoCompleteCompleteEvent, AutoCompleteModule } from 'primeng/autocomplete';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DrawerModule } from 'primeng/drawer';
import { MessageModule } from 'primeng/message';
import { ConfirmationService, MessageService } from 'primeng/api';

import { DeployedEmployee, DeploymentDetail } from '../../../../core/deployments/deployment.model';
import { DeploymentsService } from '../../../../core/deployments/deployments.service';
import { MemberDirectoryService, OrgMember } from '../../../../core/members/member-directory.service';
import { apiErrorMessage } from '../../../../shared/utils/api-error.utils';
import { DeploymentFormDialog } from '../deployment-form-dialog/deployment-form-dialog';
import {
  DEPLOYMENT_STATUS_LABELS,
  DEPLOYMENT_STATUS_TONE,
  deploymentStatus,
  formatCalendarDate,
  formatDateRange,
} from '../deployment-dates';
import { MatchText } from '../../../../shared/ui/match-text/match-text';

const MEMBER_SEARCH_LIMIT = 20;

type LoadState = 'idle' | 'loading' | 'ready' | 'error';

/**
 * One deployment: its details, archive/restore, and the people deployed under
 * it, each with their own dates inside the deployment's dates.
 */
@Component({
  selector: 'app-deployment-drawer',
  imports: [
    MatchText,
    ReactiveFormsModule,
    DrawerModule,
    ButtonModule,
    AutoCompleteModule,
    ConfirmDialogModule,
    MessageModule,
    DeploymentFormDialog,
  ],
  providers: [ConfirmationService],
  templateUrl: './deployment-drawer.html',
  styleUrl: './deployment-drawer.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeploymentDrawer {
  private readonly deploymentsService = inject(DeploymentsService);
  private readonly memberDirectory = inject(MemberDirectoryService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  /** The deployment to show; null keeps the drawer closed. */
  readonly deploymentId = input<string | null>(null);
  readonly clientId = input.required<string>();
  readonly closed = output<void>();
  /** Any saved change, so the list can refresh its row. */
  readonly changed = output<DeploymentDetail>();

  protected readonly statusLabels = DEPLOYMENT_STATUS_LABELS;
  protected readonly statusTone = DEPLOYMENT_STATUS_TONE;
  protected readonly formatDate = formatCalendarDate;
  protected readonly formatRange = formatDateRange;

  readonly state = signal<LoadState>('idle');
  readonly detail = signal<DeploymentDetail | null>(null);
  readonly status = computed(() => {
    const detail = this.detail();
    return detail ? deploymentStatus(detail) : null;
  });
  readonly isReadOnly = computed(() => this.detail()?.isArchived ?? true);
  readonly isBusy = signal(false);
  readonly editVisible = signal(false);

  readonly memberSuggestions = signal<OrgMember[]>([]);
  /** What the suggestions were searched with, for the bold match. */
  readonly memberQuery = signal('');
  readonly addForm = new FormGroup({
    member: new FormControl<OrgMember | null>(null, Validators.required),
    startDate: new FormControl('', { nonNullable: true }),
    endDate: new FormControl('', { nonNullable: true }),
  });
  readonly addAttempted = signal(false);
  readonly addError = signal<string | null>(null);
  readonly isAdding = signal(false);

  /** The person whose dates are being edited in place. */
  readonly editingMemberId = signal<string | null>(null);
  readonly editForm = new FormGroup({
    startDate: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    endDate: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });
  readonly editError = signal<string | null>(null);
  readonly savingMemberId = signal<string | null>(null);

  private requestId = 0;

  constructor() {
    effect(() => {
      const id = this.deploymentId();
      untracked(() => this.open(id));
    });
  }

  onVisibleChange(visible: boolean): void {
    if (!visible) this.closed.emit();
  }

  retry(): void {
    this.open(this.deploymentId());
  }

  onEdited(detail: DeploymentDetail): void {
    this.applyDetail(detail);
    this.messageService.add({ severity: 'success', summary: 'Deployment saved', detail: detail.name });
  }

  confirmArchive(): void {
    const detail = this.detail();
    if (!detail) return;
    this.confirmationService.confirm({
      header: 'Archive deployment',
      message: `Archive "${detail.name}"? It stays in reports and past days, but no one can choose it when clocking in, and it can't be edited until restored.`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Archive',
      rejectLabel: 'Cancel',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: () => this.run(this.deploymentsService.archiveDeployment(detail.id), 'Deployment archived'),
    });
  }

  restore(): void {
    const detail = this.detail();
    if (detail) this.run(this.deploymentsService.restoreDeployment(detail.id), 'Deployment restored');
  }

  searchMembers(event: AutoCompleteCompleteEvent): void {
    this.memberQuery.set(event.query);
    this.memberDirectory
      .list({ page: 1, limit: MEMBER_SEARCH_LIMIT, search: event.query, sortField: 'name', sortOrder: 'asc' })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => this.memberSuggestions.set(response.data),
        error: () => this.memberSuggestions.set([]),
      });
  }

  addEmployee(): void {
    const detail = this.detail();
    this.addAttempted.set(true);
    this.addError.set(null);
    const { member, startDate, endDate } = this.addForm.getRawValue();
    if (!detail || !member) return;
    if (startDate && endDate && endDate < startDate) {
      this.addError.set("The end date can't be before the start date.");
      return;
    }

    this.isAdding.set(true);
    this.deploymentsService
      .addDeployedEmployee(detail.id, {
        userId: member.userId,
        ...(startDate ? { startDate } : {}),
        ...(endDate ? { endDate } : {}),
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isAdding.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.applyDetail(updated);
          this.resetAddForm();
          this.messageService.add({ severity: 'success', summary: 'Person deployed', detail: member.displayName });
        },
        error: (err: unknown) => this.addError.set(apiErrorMessage(err, 'This person was not added. Try again.')),
      });
  }

  startEditing(member: DeployedEmployee): void {
    this.editError.set(null);
    this.editForm.reset({ startDate: member.startDate, endDate: member.endDate });
    this.editingMemberId.set(member.id);
  }

  cancelEditing(): void {
    this.editingMemberId.set(null);
    this.editError.set(null);
  }

  saveEditing(member: DeployedEmployee): void {
    const detail = this.detail();
    const { startDate, endDate } = this.editForm.getRawValue();
    if (!detail) return;
    if (!startDate || !endDate) {
      this.editError.set('Enter both dates.');
      return;
    }
    if (endDate < startDate) {
      this.editError.set("The end date can't be before the start date.");
      return;
    }

    this.savingMemberId.set(member.id);
    this.deploymentsService
      .updateDeployedEmployee(detail.id, member.id, { startDate, endDate })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.savingMemberId.set(null)),
      )
      .subscribe({
        next: (updated) => {
          this.editingMemberId.set(null);
          this.applyDetail(updated);
          this.messageService.add({ severity: 'success', summary: 'Dates saved', detail: this.personName(member) });
        },
        error: (err: unknown) => this.editError.set(apiErrorMessage(err, 'The dates were not saved. Try again.')),
      });
  }

  confirmRemove(member: DeployedEmployee): void {
    const detail = this.detail();
    if (!detail) return;
    this.confirmationService.confirm({
      header: 'Remove from deployment',
      message: `Remove ${this.personName(member)} from "${detail.name}"?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Remove',
      rejectLabel: 'Cancel',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: () =>
        this.run(this.deploymentsService.removeDeployedEmployee(detail.id, member.id), 'Removed from deployment'),
    });
  }

  personName(member: DeployedEmployee): string {
    return member.user.name?.trim() || member.user.email;
  }

  protected addMemberInvalid(): boolean {
    return this.addAttempted() && !this.addForm.controls.member.value;
  }

  private open(id: string | null): void {
    const requestId = ++this.requestId;
    this.editingMemberId.set(null);
    this.resetAddForm();
    if (!id) {
      this.state.set('idle');
      this.detail.set(null);
      return;
    }
    this.state.set('loading');
    this.deploymentsService
      .getDeployment(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (detail) => {
          if (requestId !== this.requestId) return;
          this.detail.set(detail);
          this.state.set('ready');
        },
        error: () => {
          if (requestId === this.requestId) this.state.set('error');
        },
      });
  }

  /** Archive, restore or remove: one call that answers with the updated deployment. */
  private run(request$: Observable<DeploymentDetail>, summary: string): void {
    this.isBusy.set(true);
    request$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isBusy.set(false)),
      )
      .subscribe({
        next: (detail) => {
          this.applyDetail(detail);
          this.messageService.add({ severity: 'success', summary, detail: detail.name });
        },
        error: (err: unknown) =>
          this.messageService.add({ severity: 'error', summary: 'Not saved', detail: apiErrorMessage(err, 'Try again.') }),
      });
  }

  private applyDetail(detail: DeploymentDetail): void {
    this.detail.set(detail);
    this.state.set('ready');
    this.changed.emit(detail);
  }

  private resetAddForm(): void {
    this.addAttempted.set(false);
    this.addError.set(null);
    this.addForm.reset({ member: null, startDate: '', endDate: '' });
  }
}
