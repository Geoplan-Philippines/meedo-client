import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { auditTime, finalize, interval } from 'rxjs';

import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { MessageModule } from 'primeng/message';
import { ToastModule } from 'primeng/toast';
import { MessageService } from 'primeng/api';
import { RouterLink } from '@angular/router';

import { AttendanceService } from '../services/attendance.service';
import { AuthService } from '../../../../core/auth/auth.service';
import { Roster } from '../roster/roster';
import { AttendanceStatusBadge } from '../shared/attendance-status-badge';
import { expectedSourceLabel, formatHours } from '../shared/attendance-status.util';
import { EVENT_TYPE_LABELS, isVoided, manilaDateKey } from '../shared/attendance-punch.util';
import { WorkingForBadge } from '../shared/working-for-badge';
import { CorrectionDialog } from '../corrections/correction-dialog/correction-dialog';
import {
  AttendanceEvent,
  AttendanceEventType,
  AttendanceRecord,
  AttendanceSource,
  DailyAttendanceSummary,
  ManualEventType,
  WorkType,
  WorkingFor,
  workingForLabel,
} from '../models/attendance.model';

import { PageLayout } from '../../../../shared/ui/page-layout/page-layout';
import { apiErrorMessage } from '../../../../shared/utils/api-error.utils';
/** Clock tick driving the live "elapsed" counter while clocked in. */
const CLOCK_TICK_MS = 1_000;
/** Minimum gap between reverse-geocode calls — OSM Nominatim allows ≤ 1 req/s. */
const GEOCODE_MIN_INTERVAL_MS = 2_000;
/** Recent days checked for a missing time-out on load. */
const RECENT_DAYS_CHECKED = 7;
/** The "Working for" choice meaning Internal (a deployment choice is its id). */
const INTERNAL_CHOICE = 'internal';

interface WorkTypeOption {
  readonly type: WorkType;
  readonly label: string;
  readonly icon: string;
  readonly source: AttendanceSource;
  readonly inEvent: ManualEventType;
  readonly outEvent: ManualEventType;
}

type PunchMode = 'in' | 'out';

@Component({
  selector: 'app-attendance-timesheet',
  imports: [
    PageLayout,
    ButtonModule,
    DialogModule,
    MessageModule,
    ToastModule,
    DatePipe,
    RouterLink,
    Roster,
    AttendanceStatusBadge,
    WorkingForBadge,
    CorrectionDialog,
  ],
  providers: [MessageService],
  templateUrl: './timesheet.html',
  styleUrl: './timesheet.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Timesheet implements OnInit {
  private readonly attendanceService = inject(AttendanceService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly authService = inject(AuthService);

  private readonly roster = viewChild(Roster);

  readonly workTypes: readonly WorkTypeOption[] = [
    {
      type: 'HOME',
      label: 'Home',
      icon: 'pi pi-home',
      source: 'WFH',
      inEvent: 'WFH_IN',
      outEvent: 'WFH_OUT',
    },
    {
      type: 'OFFICE',
      label: 'Office',
      icon: 'pi pi-briefcase',
      source: 'OFFICE',
      inEvent: 'OFFICE_IN',
      outEvent: 'OFFICE_OUT',
    },
    {
      type: 'FIELD',
      label: 'Field',
      icon: 'pi pi-map-marker',
      source: 'FIELD',
      inEvent: 'FIELD_IN',
      outEvent: 'FIELD_OUT',
    },
  ];

  // Punch dialog state.
  readonly dialogVisible = signal(false);
  readonly dialogMode = signal<PunchMode>('in');
  readonly dialogStep = signal<'select' | 'confirm'>('select');
  readonly selectedWorkType = signal<WorkTypeOption | null>(null);
  readonly isPunching = signal(false);

  // Current user's computed attendance for today.
  readonly summary = signal<DailyAttendanceSummary | null>(null);
  readonly isLoadingSummary = signal(false);

  // Live clock for the elapsed counter and confirmation timestamp.
  readonly now = signal(Date.now());

  // Geolocation — punches are gated until the browser yields a fix.
  readonly coords = signal<{ latitude: number; longitude: number } | null>(null);
  readonly locationStatus = signal<'pending' | 'ready' | 'denied' | 'unavailable'>('pending');
  readonly hasLocation = computed(() => this.coords() !== null);

  /** Human-readable address resolved from the current fix (null while resolving). */
  readonly locationLabel = signal<string | null>(null);
  /** Raw coordinate fallback shown until the address resolves. */
  readonly coordinateLabel = computed(() => {
    const c = this.coords();
    return c ? `${c.latitude.toFixed(5)}, ${c.longitude.toFixed(5)}` : null;
  });
  private lastGeocodeKey = '';
  private lastGeocodeAt = 0;

  readonly firstIn = computed(() => this.summary()?.firstIn ?? null);
  readonly lastOut = computed(() => this.summary()?.lastOut ?? null);
  readonly billableHours = computed(() => this.summary()?.billableHours ?? null);
  /** The day's punches that count (voided ones are kept on record but ignored). */
  private readonly events = computed<AttendanceEvent[]>(() =>
    (this.summary()?.events ?? []).filter((event) => !isVoided(event)),
  );
  /** `YYYY-MM-DD` of the day on screen: an overnight day still open, else today. */
  private readonly summaryDateKey = computed(() => {
    const date = this.summary()?.date;
    return date ? manilaDateKey(date) : manilaDateKey();
  });

  /* ─── Working for ─────────────────────────────────────── */

  readonly internalChoice = INTERNAL_CHOICE;
  /** Client deployments the user is on today; empty means every day is Internal. */
  readonly activeDeployments = signal<WorkingFor[]>([]);
  /** The day's account, once a clock-in set it. */
  readonly dayWorkingFor = computed(() => this.summary()?.workingFor ?? null);
  readonly isWorkingForLocked = computed(() => this.summary()?.isWorkingForLocked ?? false);
  /** Deployed people pick Internal or a client before their first clock-in of the day. */
  readonly needsWorkingForChoice = computed(() => this.activeDeployments().length > 0 && !this.isWorkingForLocked());
  /** Show the day's account on the page once it's set, or when the user could work for a client. */
  readonly showsWorkingFor = computed(() => this.isWorkingForLocked() || this.activeDeployments().length > 0);
  /** `internal` or a deployment id; null until chosen. */
  readonly workingForChoice = signal<string | null>(null);
  readonly workingForOptions = computed(() => {
    const deployments = this.activeDeployments();
    const perClient = new Map<string, number>();
    deployments.forEach((d) => perClient.set(d.clientId, (perClient.get(d.clientId) ?? 0) + 1));
    return [
      { value: INTERNAL_CHOICE, label: 'Internal', detail: 'Geoplan work' },
      ...deployments.map((d) => ({
        value: d.deploymentId,
        label: d.clientName,
        detail: (perClient.get(d.clientId) ?? 0) > 1 ? d.deploymentName : null,
      })),
    ];
  });
  readonly chosenWorkingForLabel = computed(() => {
    if (this.isWorkingForLocked()) return workingForLabel(this.dayWorkingFor());
    const choice = this.workingForChoice();
    if (!choice) return null;
    return this.workingForOptions().find((option) => option.value === choice)?.label ?? null;
  });

  /* ─── Corrections ─────────────────────────────────────── */

  readonly correctionDialogVisible = signal(false);
  /** Recent days left open for more than 16 hours. */
  readonly missingTimeOutDays = signal<AttendanceRecord[]>([]);
  readonly missingTimeOutLabel = computed(() => {
    const days = this.missingTimeOutDays();
    if (days.length === 0) return null;
    const dates = days.map((day) => manilaDateKey(day.date)).join(', ');
    return `Your attendance on ${dates} has no clock-out.`;
  });

  /** Today's schedule-derived grade (status, expected hours, work mode). */
  readonly status = computed(() => this.summary()?.status ?? null);
  readonly expectedLabel = computed(() => {
    const status = this.status();
    if (!status || status.expectedHours <= 0) return null;
    return formatHours(status.expectedHours);
  });
  readonly expectedModeLabel = computed(() => {
    const status = this.status();
    return status ? expectedSourceLabel(status) : null;
  });

  readonly hasClockedIn = computed(() => this.firstIn() !== null);

  /** The most recent event today — drives Time Out's inferred work type. */
  private readonly lastEvent = computed<AttendanceEvent | null>(() => {
    const events = this.events();
    return events.length ? events[events.length - 1] : null;
  });

  readonly canTimeOut = computed(() => this.lastEvent() !== null);

  readonly dialogTitle = computed(() =>
    this.dialogStep() === 'select'
      ? 'Work Type'
      : this.dialogMode() === 'in'
        ? 'Confirm Clock In'
        : 'Confirm Clock Out',
  );

  /** Whether a distinct clock-out exists; otherwise the day is still open. */
  private readonly hasClosed = computed(() => {
    const first = this.firstIn();
    const last = this.lastOut();
    return !!first && !!last && new Date(last).getTime() > new Date(first).getTime();
  });

  /** The elapsed counter is running: clocked in, with no later clock-out. */
  readonly isOnShift = computed(() => this.hasClockedIn() && !this.hasClosed());

  /** Live span from first-in to last-out (or now while still clocked in). */
  readonly elapsedLabel = computed(() => {
    const first = this.firstIn();
    if (!first) return '—';
    const start = new Date(first).getTime();
    const end = this.hasClosed() ? new Date(this.lastOut()!).getTime() : this.now();
    return this.formatDuration(Math.max(0, end - start));
  });

  ngOnInit(): void {
    this.loadSummary(false);
    this.loadActiveDeployments();
    this.loadMissingTimeOuts();
    this.watchLocation();

    this.attendanceService.updates$
      .pipe(auditTime(500), takeUntilDestroyed(this.destroyRef))
      .subscribe((update) => {
        const userId = this.authService.currentUser()?.id;
        // The day on screen may be yesterday's overnight shift; a punch may also start today.
        const watchedDates = new Set([this.summaryDateKey(), manilaDateKey()]);
        const mine = update.affected?.filter((target) => target.employeeId === userId) ?? [];
        if (!update.affected?.length || mine.some((target) => watchedDates.has(target.date))) {
          this.loadSummary(true);
        }
        if (!update.affected?.length || mine.length > 0) this.loadMissingTimeOuts();
      });

    interval(CLOCK_TICK_MS)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.now.set(Date.now()));
  }

  /* ─── Geolocation ────────────────────────────────────── */

  private watchLocation(): void {
    if (!('geolocation' in navigator)) {
      this.locationStatus.set('unavailable');
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        const latitude = position.coords.latitude;
        const longitude = position.coords.longitude;
        this.coords.set({ latitude, longitude });
        this.locationStatus.set('ready');
        void this.resolveAddress(latitude, longitude);
      },
      (error) => {
        this.coords.set(null);
        this.locationStatus.set(
          error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable',
        );
      },
      { enableHighAccuracy: true, maximumAge: 30_000, timeout: 27_000 },
    );

    this.destroyRef.onDestroy(() => navigator.geolocation.clearWatch(watchId));
  }

  /**
   * Reverse-geocode the fix into a readable address via OSM Nominatim. Uses
   * native fetch so the auth interceptor's credentialed/withCredentials clone
   * (which Nominatim's wildcard CORS rejects) never touches the request. Skips
   * refetching while the rounded position is unchanged to respect rate limits.
   */
  private async resolveAddress(latitude: number, longitude: number): Promise<void> {
    const key = `${latitude.toFixed(4)},${longitude.toFixed(4)}`;
    if (key === this.lastGeocodeKey) return;

    // Time-gate on top of the position dedupe: if a jittery fix crosses a 4th-
    // decimal boundary repeatedly, skip until the rate-limit window passes. The
    // next fix retries, so the address still resolves shortly.
    const now = Date.now();
    if (now - this.lastGeocodeAt < GEOCODE_MIN_INTERVAL_MS) return;

    this.lastGeocodeKey = key;
    this.lastGeocodeAt = now;

    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}`;
      const response = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error(`Reverse geocode failed: ${response.status}`);

      const data = (await response.json()) as { display_name?: string };
      this.locationLabel.set(data.display_name ?? null);
    } catch (err) {
      console.error('Error resolving address:', err);
      this.locationLabel.set(null);
    }
  }

  /* ─── Dialog flow ────────────────────────────────────── */

  openTimeIn(): void {
    this.dialogMode.set('in');
    this.dialogStep.set('select');
    this.selectedWorkType.set(null);
    this.workingForChoice.set(null);
    this.dialogVisible.set(true);
  }

  chooseWorkingFor(choice: string): void {
    this.workingForChoice.set(choice);
  }

  /** Work type buttons wait for the "Working for" choice when one is needed. */
  readonly canChooseWorkType = computed(() => !this.needsWorkingForChoice() || this.workingForChoice() !== null);

  openCorrectionRequest(): void {
    this.correctionDialogVisible.set(true);
  }

  onCorrectionRequested(): void {
    this.messageService.add({
      severity: 'success',
      summary: 'Request sent',
      detail: 'An owner or admin will review it. Follow it under Corrections.',
    });
  }

  openTimeOut(): void {
    const last = this.lastEvent();
    if (!last) {
      this.messageService.add({
        severity: 'warn',
        summary: 'No clock in',
        detail: 'Record a clock in before clocking out.',
      });
      return;
    }

    // Time Out mirrors the source of the most recent event of the day.
    const workType = this.workTypeForSource(last.source);
    this.dialogMode.set('out');
    this.dialogStep.set('confirm');
    this.selectedWorkType.set(workType);
    this.dialogVisible.set(true);
  }

  selectWorkType(option: WorkTypeOption): void {
    if (!this.canChooseWorkType()) return;
    this.selectedWorkType.set(option);
    this.dialogStep.set('confirm');
  }

  backToSelect(): void {
    this.dialogStep.set('select');
  }

  closeDialog(): void {
    if (this.isPunching()) return;
    this.dialogVisible.set(false);
  }

  confirmPunch(): void {
    const option = this.selectedWorkType();
    if (!option) return;

    const isIn = this.dialogMode() === 'in';
    const eventType = isIn ? option.inEvent : option.outEvent;
    const coords = this.coords();

    this.isPunching.set(true);
    this.attendanceService
      .recordEvent({
        eventType,
        latitude: coords?.latitude,
        longitude: coords?.longitude,
        ...(isIn && this.needsWorkingForChoice() ? { deploymentId: this.chosenDeploymentId() } : {}),
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isPunching.set(false)),
      )
      .subscribe({
        next: (event) => {
          this.messageService.add({
            severity: 'success',
            summary: this.dialogMode() === 'in' ? 'Clocked in' : 'Clocked out',
            detail: `${this.eventTypeLabel(event.eventType)} at ${this.formatTime(event.timestamp)}`,
          });
          this.dialogVisible.set(false);
          // Reflect the punch immediately, then refresh the roster row.
          this.loadSummary(true);
          this.roster()?.reload();
        },
        error: (err: unknown) => {
          console.error('Error recording attendance event:', err);
          this.messageService.add({
            severity: 'error',
            summary: 'Attendance not saved',
            detail: apiErrorMessage(err, 'Try again.'),
            life: 8000,
          });
          // A conflict means the day's account changed elsewhere; show what it is now.
          this.loadSummary(true);
        },
      });
  }

  /** The chosen deployment, or null for Internal. */
  private chosenDeploymentId(): string | null {
    const choice = this.workingForChoice();
    return !choice || choice === INTERNAL_CHOICE ? null : choice;
  }

  /* ─── Data loading ───────────────────────────────────── */

  private loadSummary(silent: boolean): void {
    if (!silent) this.isLoadingSummary.set(true);

    this.attendanceService
      .getDailySummary()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isLoadingSummary.set(false)),
      )
      .subscribe({
        next: (summary) => this.summary.set(summary),
        error: (err: unknown) => {
          console.error('Error loading attendance summary:', err);
          if (!silent) {
            this.messageService.add({
              severity: 'error',
              summary: 'Attendance not loaded',
              detail: 'Try again.',
            });
          }
        },
      });
  }

  private loadActiveDeployments(): void {
    this.attendanceService
      .getActiveDeployments()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (deployments) => this.activeDeployments.set(deployments),
        error: (err: unknown) => console.error('Error loading active deployments:', err),
      });
  }

  /** Flag recent days that never got a clock-out, so the user can ask for a fix. */
  private loadMissingTimeOuts(): void {
    this.attendanceService
      .getHistory({ page: 1, limit: RECENT_DAYS_CHECKED })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => this.missingTimeOutDays.set(res.data.filter((day) => day.missingTimeOut)),
        error: (err: unknown) => console.error('Error checking recent attendance:', err),
      });
  }

  /* ─── Helpers ────────────────────────────────────────── */

  private workTypeForSource(source: AttendanceSource): WorkTypeOption {
    return this.workTypes.find((option) => option.source === source) ?? this.workTypes[0];
  }

  private eventTypeLabel(eventType: AttendanceEventType): string {
    return EVENT_TYPE_LABELS[eventType] ?? eventType;
  }

  private formatTime(iso: string): string {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  private formatDuration(ms: number): string {
    const totalSeconds = Math.floor(ms / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
}
