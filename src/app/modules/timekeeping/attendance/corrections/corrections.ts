import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Observable, finalize } from 'rxjs';

import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { TextareaModule } from 'primeng/textarea';
import { ToastModule } from 'primeng/toast';
import { MessageService } from 'primeng/api';

import { AuthService } from '../../../../core/auth/auth.service';
import { injectListState } from '../../../../shared/data/url-list-state';
import { EmptyState } from '../../../../shared/ui/empty-state/empty-state';
import { ListPaginator } from '../../../../shared/ui/list-paginator/list-paginator';
import { PageLayout } from '../../../../shared/ui/page-layout/page-layout';
import { apiErrorMessage } from '../../../../shared/utils/api-error.utils';
import {
  AttendanceCorrection,
  AttendanceCorrectionKind,
  AttendanceCorrectionStatus,
  CORRECTION_REASON_MAX_LENGTH,
} from '../models/attendance.model';
import { AttendanceService } from '../services/attendance.service';
import {
  CORRECTION_KIND_LABELS,
  CORRECTION_STATUS_LABELS,
  CORRECTION_STATUS_TONE,
} from '../shared/attendance-punch.util';
import { CorrectionDialog } from './correction-dialog/correction-dialog';

/** Status filter value that lists every status. */
const ALL_STATUSES = 'all';

/**
 * Attendance corrections. Owners and admins work the queue (approve, or reject
 * with a note); everyone else follows their own requests and can cancel one
 * while it is pending.
 */
@Component({
  selector: 'app-attendance-corrections',
  imports: [
    PageLayout,
    TableModule,
    ButtonModule,
    SelectModule,
    DialogModule,
    TextareaModule,
    MessageModule,
    ToastModule,
    FormsModule,
    RouterLink,
    DatePipe,
    EmptyState,
    ListPaginator,
    CorrectionDialog,
  ],
  providers: [MessageService],
  templateUrl: './corrections.html',
  styleUrl: './corrections.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Corrections {
  private readonly attendanceService = inject(AttendanceService);
  private readonly authService = inject(AuthService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly isAdmin = this.authService.isAdmin;
  private readonly userId = computed(() => this.authService.currentUser()?.id ?? null);

  /** Pending first: that's the queue admins work, and what members check on. */
  readonly list = injectListState({ pageSize: 25, filters: { status: 'PENDING' as string } });

  readonly statusOptions: { label: string; value: string }[] = [
    { label: 'Pending', value: 'PENDING' },
    { label: 'Approved', value: 'APPROVED' },
    { label: 'Rejected', value: 'REJECTED' },
    { label: 'Cancelled', value: 'CANCELLED' },
    { label: 'All statuses', value: ALL_STATUSES },
  ];
  protected readonly noteMaxLength = CORRECTION_REASON_MAX_LENGTH;

  readonly corrections = signal<AttendanceCorrection[]>([]);
  readonly total = signal(0);
  readonly isLoading = signal(false);
  /** Correction ids with an approve, reject or cancel in flight. */
  readonly busyIds = signal<ReadonlySet<string>>(new Set());

  readonly requestDialogVisible = signal(false);

  readonly rejecting = signal<AttendanceCorrection | null>(null);
  readonly rejectNote = signal('');
  readonly rejectAttempted = signal(false);
  readonly isRejecting = signal(false);

  readonly heading = computed(() => (this.isAdmin() ? 'Attendance corrections' : 'My corrections'));
  readonly subtitle = computed(() =>
    this.isAdmin()
      ? 'Approve or reject requests to fix attendance. Every decision is recorded.'
      : 'Ask to add a missed punch or change who a day was for. An owner or admin decides.',
  );
  readonly emptyDescription = computed(() => {
    const status = this.list.filters().status;
    if (status === 'PENDING') return this.isAdmin() ? 'No requests are waiting for a decision.' : 'You have no pending requests.';
    return 'No corrections match this filter.';
  });

  private requestId = 0;

  constructor() {
    effect(() => {
      this.list.query();
      untracked(() => this.load());
    });
  }

  kindLabel(kind: AttendanceCorrectionKind): string {
    return CORRECTION_KIND_LABELS[kind];
  }

  statusLabel(status: AttendanceCorrectionStatus): string {
    return CORRECTION_STATUS_LABELS[status];
  }

  statusClass(status: AttendanceCorrectionStatus): string {
    return CORRECTION_STATUS_TONE[status];
  }

  setStatus(status: string | null): void {
    this.list.setFilter('status', status ?? 'PENDING');
  }

  canDecide(correction: AttendanceCorrection): boolean {
    return this.isAdmin() && correction.status === 'PENDING';
  }

  canCancel(correction: AttendanceCorrection): boolean {
    return correction.status === 'PENDING' && correction.requestedBy?.id === this.userId();
  }

  isBusy(correction: AttendanceCorrection): boolean {
    return this.busyIds().has(correction.id);
  }

  approve(correction: AttendanceCorrection): void {
    this.decide(correction, this.attendanceService.approveCorrection(correction.id), 'Correction approved', 'The change is applied.');
  }

  cancel(correction: AttendanceCorrection): void {
    this.decide(correction, this.attendanceService.cancelCorrection(correction.id), 'Request cancelled', correction.summary);
  }

  openReject(correction: AttendanceCorrection): void {
    this.rejectNote.set('');
    this.rejectAttempted.set(false);
    this.rejecting.set(correction);
  }

  closeReject(): void {
    if (this.isRejecting()) return;
    this.rejecting.set(null);
  }

  confirmReject(): void {
    const correction = this.rejecting();
    this.rejectAttempted.set(true);
    const note = this.rejectNote().trim();
    if (!correction || !note) return;

    this.isRejecting.set(true);
    this.attendanceService
      .rejectCorrection(correction.id, note)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isRejecting.set(false)),
      )
      .subscribe({
        next: (updated) => {
          this.rejecting.set(null);
          this.replace(updated);
          this.messageService.add({ severity: 'success', summary: 'Correction rejected', detail: 'The employee is notified.' });
        },
        error: (err: unknown) =>
          this.messageService.add({ severity: 'error', summary: 'Not rejected', detail: apiErrorMessage(err, 'Try again.') }),
      });
  }

  onRequested(correction: AttendanceCorrection): void {
    this.messageService.add({ severity: 'success', summary: 'Request sent', detail: correction.summary });
    if (this.list.filters().status === 'PENDING' || this.list.filters().status === ALL_STATUSES) this.load();
  }

  personName(person: { name: string | null; email: string } | null): string {
    return person ? (person.name?.trim() || person.email) : '—';
  }

  private decide(
    correction: AttendanceCorrection,
    request$: Observable<AttendanceCorrection>,
    summary: string,
    detail: string,
  ): void {
    this.setBusy(correction.id, true);
    request$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.setBusy(correction.id, false)),
      )
      .subscribe({
        next: (updated) => {
          this.replace(updated);
          this.messageService.add({ severity: 'success', summary, detail });
        },
        error: (err: unknown) =>
          this.messageService.add({ severity: 'error', summary: 'Not saved', detail: apiErrorMessage(err, 'Try again.') }),
      });
  }

  /** Show a decided row in place; it leaves the Pending view on the next load. */
  private replace(updated: AttendanceCorrection): void {
    this.corrections.update((rows) => rows.map((row) => (row.id === updated.id ? updated : row)));
  }

  private setBusy(id: string, busy: boolean): void {
    this.busyIds.update((ids) => {
      const next = new Set(ids);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  private load(): void {
    const requestId = ++this.requestId;
    const status = this.list.filters().status;
    this.isLoading.set(true);
    this.attendanceService
      .getCorrections({
        page: this.list.page(),
        limit: this.list.pageSize(),
        status: status === ALL_STATUSES ? undefined : (status as AttendanceCorrectionStatus),
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (requestId === this.requestId) this.isLoading.set(false);
        }),
      )
      .subscribe({
        next: (res) => {
          if (requestId !== this.requestId) return;
          this.corrections.set(res.data);
          this.total.set(res.meta.total);
        },
        error: (err: unknown) => {
          if (requestId !== this.requestId) return;
          this.corrections.set([]);
          this.total.set(0);
          this.messageService.add({
            severity: 'error',
            summary: 'Corrections not loaded',
            detail: apiErrorMessage(err, 'Try again.'),
          });
        },
      });
  }
}
