import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { finalize } from 'rxjs';

import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { TextareaModule } from 'primeng/textarea';

import {
  DEPLOYMENT_HEADCOUNT_MAX,
  DEPLOYMENT_NAME_MAX_LENGTH,
  DEPLOYMENT_NOTES_MAX_LENGTH,
  Deployment,
  DeploymentDetail,
  SaveDeploymentPayload,
} from '../../../../core/deployments/deployment.model';
import { DeploymentsService } from '../../../../core/deployments/deployments.service';
import { apiErrorMessage } from '../../../../shared/utils/api-error.utils';

function endNotBeforeStart(group: AbstractControl): ValidationErrors | null {
  const { startDate, endDate } = (group as FormGroup).getRawValue() as { startDate: string; endDate: string };
  return startDate && endDate && endDate < startDate ? { endBeforeStart: true } : null;
}

/** Create a deployment for `clientId`, or edit `deployment`. */
@Component({
  selector: 'app-deployment-form-dialog',
  imports: [ReactiveFormsModule, DialogModule, ButtonModule, InputTextModule, InputNumberModule, TextareaModule, MessageModule],
  templateUrl: './deployment-form-dialog.html',
  styleUrl: './deployment-form-dialog.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeploymentFormDialog {
  private readonly deploymentsService = inject(DeploymentsService);
  private readonly destroyRef = inject(DestroyRef);

  readonly visible = model(false);
  readonly clientId = input.required<string>();
  /** The deployment to edit; null creates one. */
  readonly deployment = input<Deployment | null>(null);
  readonly saved = output<DeploymentDetail>();

  protected readonly nameMaxLength = DEPLOYMENT_NAME_MAX_LENGTH;
  protected readonly notesMaxLength = DEPLOYMENT_NOTES_MAX_LENGTH;
  protected readonly headcountMax = DEPLOYMENT_HEADCOUNT_MAX;

  readonly form = new FormGroup(
    {
      name: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(DEPLOYMENT_NAME_MAX_LENGTH)],
      }),
      startDate: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      endDate: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      headcount: new FormControl<number | null>(null, [Validators.min(1), Validators.max(DEPLOYMENT_HEADCOUNT_MAX)]),
      notes: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(DEPLOYMENT_NOTES_MAX_LENGTH)] }),
    },
    { validators: endNotBeforeStart },
  );

  protected readonly isEdit = computed(() => this.deployment() !== null);
  protected readonly isSaving = signal(false);
  protected readonly submitAttempted = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  constructor() {
    effect(() => {
      if (!this.visible()) return;
      untracked(() => this.resetForm());
    });
  }

  close(): void {
    if (this.isSaving()) return;
    this.visible.set(false);
  }

  protected showError(name: 'name' | 'startDate' | 'endDate' | 'headcount' | 'notes'): boolean {
    const control = this.form.controls[name];
    return control.invalid && (control.touched || this.submitAttempted());
  }

  protected showRangeError(): boolean {
    return this.form.hasError('endBeforeStart') && (this.form.controls.endDate.touched || this.submitAttempted());
  }

  submit(): void {
    this.submitAttempted.set(true);
    this.errorMessage.set(null);
    this.form.markAllAsTouched();
    if (this.form.invalid) return;

    const value = this.form.getRawValue();
    const payload: SaveDeploymentPayload = {
      name: value.name.trim(),
      startDate: value.startDate,
      endDate: value.endDate,
      headcount: value.headcount ?? null,
      notes: value.notes.trim() || null,
    };
    const existing = this.deployment();
    const request$ = existing
      ? this.deploymentsService.updateDeployment(existing.id, payload)
      : this.deploymentsService.createDeployment({ ...payload, clientId: this.clientId() });

    this.isSaving.set(true);
    request$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isSaving.set(false)),
      )
      .subscribe({
        next: (deployment) => {
          this.saved.emit(deployment);
          this.visible.set(false);
        },
        error: (err: unknown) => this.errorMessage.set(apiErrorMessage(err, 'The deployment was not saved. Try again.')),
      });
  }

  private resetForm(): void {
    const deployment = this.deployment();
    this.submitAttempted.set(false);
    this.errorMessage.set(null);
    this.form.reset({
      name: deployment?.name ?? '',
      startDate: deployment?.startDate ?? '',
      endDate: deployment?.endDate ?? '',
      headcount: deployment?.headcount ?? null,
      notes: deployment?.notes ?? '',
    });
  }
}
