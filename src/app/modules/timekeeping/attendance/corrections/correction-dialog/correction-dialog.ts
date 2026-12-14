import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize, startWith } from 'rxjs';

import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import { MessageModule } from 'primeng/message';

import { AttendanceService } from '../../services/attendance.service';
import {
  AttendanceCorrection,
  AttendanceCorrectionKind,
  AttendanceEvent,
  CORRECTION_REASON_MAX_LENGTH,
  ManualEventType,
  WorkingFor,
} from '../../models/attendance.model';
import {
  CORRECTION_KIND_LABELS,
  EVENT_TYPE_LABELS,
  MANUAL_EVENT_OPTIONS,
  isClockIn,
  manilaDateKey,
} from '../../shared/attendance-punch.util';
import { apiErrorMessage } from '../../../../../shared/utils/api-error.utils';

/** "Working for" choices besides a deployment id. */
const KEEP_ACCOUNT = '__keep__';
const INTERNAL = '__internal__';

const COMPANY_OFFSET = '+08:00';

interface Option<T> {
  label: string;
  value: T;
}

/**
 * Fix a day's attendance with a required reason.
 *  - `request` mode: an employee asks for a missed punch or a different
 *    "Working for"; an owner or admin decides later.
 *  - `admin` mode: an owner or admin adds or voids a punch, or changes
 *    "Working for", for `employeeId`; it applies at once.
 * Punches are never edited: a wrong one is voided, a missing one is added.
 */
@Component({
  selector: 'app-correction-dialog',
  imports: [ReactiveFormsModule, DialogModule, ButtonModule, SelectModule, TextareaModule, MessageModule, DatePipe],
  templateUrl: './correction-dialog.html',
  styleUrl: './correction-dialog.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CorrectionDialog {
  private readonly attendanceService = inject(AttendanceService);
  private readonly destroyRef = inject(DestroyRef);

  readonly visible = model(false);
  readonly mode = input<'request' | 'admin'>('request');
  /** Admin mode: whose attendance is corrected. */
  readonly employeeId = input<string | null>(null);
  readonly employeeName = input<string | null>(null);
  readonly initialKind = input<AttendanceCorrectionKind>('ADD_PUNCH');
  /** `YYYY-MM-DD` the form starts on; today when unset. */
  readonly initialDate = input<string | null>(null);
  /** Admin mode, VOID_PUNCH: the punch to void. */
  readonly targetEvent = input<AttendanceEvent | null>(null);

  readonly saved = output<AttendanceCorrection>();

  protected readonly reasonMaxLength = CORRECTION_REASON_MAX_LENGTH;
  protected readonly eventTypeOptions = [...MANUAL_EVENT_OPTIONS];
  protected readonly eventTypeLabels = EVENT_TYPE_LABELS;
  protected readonly today = manilaDateKey();

  readonly form = new FormGroup({
    kind: new FormControl<AttendanceCorrectionKind>('ADD_PUNCH', { nonNullable: true }),
    eventType: new FormControl<ManualEventType | null>(null),
    date: new FormControl(manilaDateKey(), { nonNullable: true }),
    time: new FormControl('', { nonNullable: true }),
    workingFor: new FormControl<string | null>(null),
    reason: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(CORRECTION_REASON_MAX_LENGTH)],
    }),
  });

  private readonly formValue = toSignal(this.form.valueChanges.pipe(startWith(this.form.getRawValue())), {
    initialValue: this.form.getRawValue(),
  });
  protected readonly kind = computed(() => this.formValue().kind ?? 'ADD_PUNCH');
  protected readonly eventType = computed(() => this.formValue().eventType ?? null);
  private readonly date = computed(() => this.formValue().date ?? this.today);

  protected readonly kindOptions = computed<Option<AttendanceCorrectionKind>[]>(() => {
    const kinds: AttendanceCorrectionKind[] =
      this.mode() === 'admin' ? ['ADD_PUNCH', 'CHANGE_ACCOUNT', 'VOID_PUNCH'] : ['ADD_PUNCH', 'CHANGE_ACCOUNT'];
    return kinds
      .filter((kind) => kind !== 'VOID_PUNCH' || this.targetEvent() !== null)
      .map((kind) => ({ label: CORRECTION_KIND_LABELS[kind], value: kind }));
  });

  /** Deployments the person was on for the chosen day. */
  private readonly deployments = signal<WorkingFor[]>([]);
  protected readonly isLoadingDeployments = signal(false);

  /** "Working for" applies to an added clock-in and to an account change. */
  protected readonly showsWorkingFor = computed(() => {
    const kind = this.kind();
    if (kind === 'CHANGE_ACCOUNT') return true;
    const eventType = this.eventType();
    return kind === 'ADD_PUNCH' && eventType !== null && isClockIn(eventType);
  });

  protected readonly workingForOptions = computed<Option<string>[]>(() => {
    const options: Option<string>[] = this.kind() === 'ADD_PUNCH'
      ? [{ label: 'Leave as recorded', value: KEEP_ACCOUNT }]
      : [];
    options.push({ label: 'Internal', value: INTERNAL });
    const clientCounts = new Map<string, number>();
    this.deployments().forEach((deployment) =>
      clientCounts.set(deployment.clientId, (clientCounts.get(deployment.clientId) ?? 0) + 1),
    );
    for (const deployment of this.deployments()) {
      const label = (clientCounts.get(deployment.clientId) ?? 0) > 1
        ? `${deployment.clientName} · ${deployment.deploymentName}`
        : deployment.clientName;
      options.push({ label, value: deployment.deploymentId });
    }
    return options;
  });

  protected readonly isSaving = signal(false);
  protected readonly submitAttempted = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly title = computed(() => {
    const name = this.employeeName();
    const base = this.mode() === 'admin' ? 'Correct attendance' : 'Request a correction';
    return name ? `${base}: ${name}` : base;
  });
  protected readonly submitLabel = computed(() => {
    if (this.mode() === 'request') return 'Send request';
    return this.kind() === 'VOID_PUNCH' ? 'Void punch' : 'Apply correction';
  });

  constructor() {
    // Reset the form each time the dialog opens.
    effect(() => {
      if (!this.visible()) return;
      untracked(() => this.resetForm());
    });

    // Reload the day's deployments when the date changes while "Working for" is shown.
    effect(() => {
      const date = this.date();
      if (!this.visible() || !this.showsWorkingFor()) return;
      untracked(() => this.loadDeployments(date));
    });
  }

  close(): void {
    if (this.isSaving()) return;
    this.visible.set(false);
  }

  submit(): void {
    this.submitAttempted.set(true);
    this.errorMessage.set(null);
    const problem = this.validate();
    if (problem) {
      this.errorMessage.set(problem);
      return;
    }

    this.isSaving.set(true);
    const request$ = this.mode() === 'admin'
      ? this.attendanceService.createAdminCorrection({ ...this.buildFields(), employeeId: this.employeeId()! })
      : this.attendanceService.requestCorrection({
          ...this.buildFields(),
          kind: this.kind() as 'ADD_PUNCH' | 'CHANGE_ACCOUNT',
        });

    request$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isSaving.set(false)),
      )
      .subscribe({
        next: (correction) => {
          this.saved.emit(correction);
          this.visible.set(false);
        },
        error: (err: unknown) => this.errorMessage.set(apiErrorMessage(err, 'The correction was not saved. Try again.')),
      });
  }

  protected reasonInvalid(): boolean {
    const control = this.form.controls.reason;
    return control.invalid && (control.touched || this.submitAttempted());
  }

  /** The first missing or wrong field, in plain words, or null. */
  private validate(): string | null {
    const value = this.form.getRawValue();
    if (this.kind() === 'ADD_PUNCH') {
      if (!value.eventType) return 'Choose the punch to add.';
      if (!value.date || !value.time) return 'Enter the date and time of the missed punch.';
      if (new Date(this.timestampIso()).getTime() > Date.now()) return 'A missed punch cannot be in the future.';
    }
    if (this.kind() === 'CHANGE_ACCOUNT') {
      if (!value.date) return 'Choose the day to change.';
      if (!value.workingFor) return 'Choose Internal or a client for "Working for".';
    }
    if (this.kind() === 'VOID_PUNCH' && !this.targetEvent()) return 'Choose the punch to void.';
    if (!value.reason.trim()) return 'Give a reason for the correction.';
    if (value.reason.length > CORRECTION_REASON_MAX_LENGTH) {
      return `Keep the reason under ${CORRECTION_REASON_MAX_LENGTH} characters.`;
    }
    return null;
  }

  private buildFields() {
    const value = this.form.getRawValue();
    const reason = value.reason.trim();
    switch (this.kind()) {
      case 'ADD_PUNCH':
        return {
          kind: 'ADD_PUNCH' as const,
          eventType: value.eventType!,
          timestamp: this.timestampIso(),
          ...(this.showsWorkingFor() ? this.deploymentField(value.workingFor) : {}),
          reason,
        };
      case 'CHANGE_ACCOUNT':
        return {
          kind: 'CHANGE_ACCOUNT' as const,
          attendanceDate: value.date,
          ...this.deploymentField(value.workingFor),
          reason,
        };
      case 'VOID_PUNCH':
        return { kind: 'VOID_PUNCH' as const, targetEventId: this.targetEvent()!.id, reason };
    }
  }

  /** `{}` leaves the account alone, `null` is Internal, an id is that deployment. */
  private deploymentField(choice: string | null): { deploymentId?: string | null } {
    if (!choice || choice === KEEP_ACCOUNT) return {};
    return { deploymentId: choice === INTERNAL ? null : choice };
  }

  private timestampIso(): string {
    const { date, time } = this.form.getRawValue();
    return new Date(`${date}T${time}:00${COMPANY_OFFSET}`).toISOString();
  }

  private resetForm(): void {
    this.submitAttempted.set(false);
    this.errorMessage.set(null);
    this.deployments.set([]);
    const kind = this.targetEvent() && this.mode() === 'admin' ? 'VOID_PUNCH' : this.initialKind();
    this.form.reset({
      kind,
      eventType: null,
      date: this.initialDate() ?? this.today,
      time: '',
      workingFor: kind === 'ADD_PUNCH' ? KEEP_ACCOUNT : null,
      reason: '',
    });
  }

  private loadDeployments(date: string): void {
    this.isLoadingDeployments.set(true);
    this.attendanceService
      .getActiveDeployments({ date, employeeId: this.mode() === 'admin' ? (this.employeeId() ?? undefined) : undefined })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isLoadingDeployments.set(false)),
      )
      .subscribe({
        next: (deployments) => {
          this.deployments.set(deployments);
          const current = this.form.controls.workingFor.value;
          const stillOffered = this.workingForOptions().some((option) => option.value === current);
          if (!stillOffered) this.form.controls.workingFor.setValue(this.kind() === 'ADD_PUNCH' ? KEEP_ACCOUNT : null);
        },
        error: () => this.deployments.set([]),
      });
  }

  /** Switching kinds resets the "Working for" choice to that kind's default. */
  protected onKindChange(kind: AttendanceCorrectionKind): void {
    this.form.controls.workingFor.setValue(kind === 'ADD_PUNCH' ? KEEP_ACCOUNT : null);
  }
}
