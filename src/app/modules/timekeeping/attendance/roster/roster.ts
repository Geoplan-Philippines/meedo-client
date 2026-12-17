import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe, DOCUMENT } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { auditTime, finalize, fromEvent } from 'rxjs';

import { TableModule } from 'primeng/table';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { SelectModule } from 'primeng/select';

import { AttendanceService } from '../services/attendance.service';
import { RosterEntry, WORKING_FOR_INTERNAL } from '../models/attendance.model';
import { DeploymentClientOption } from '../../../../core/deployments/deployment.model';
import { DeploymentsService } from '../../../../core/deployments/deployments.service';
import { MissingTimeOutFlag } from '../shared/missing-time-out-flag';
import { WorkingForBadge } from '../shared/working-for-badge';

import { ListPaginator } from '../../../../shared/ui/list-paginator/list-paginator';
import { injectListState } from '../../../../shared/data/url-list-state';
import { EmptyState } from '../../../../shared/ui/empty-state/empty-state';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputTextModule } from 'primeng/inputtext';
const DAY_MS = 24 * 60 * 60 * 1000;

@Component({
  selector: 'app-attendance-roster',
  imports: [
    ListPaginator,
    EmptyState,
    IconFieldModule,
    InputIconModule,
    InputTextModule,
    TableModule,
    ButtonModule,
    DatePickerModule,
    SelectModule,
    FormsModule,
    DatePipe,
    WorkingForBadge,
    MissingTimeOutFlag,
  ],
  templateUrl: './roster.html',
  styleUrl: './roster.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Roster implements OnInit {
  private readonly attendanceService = inject(AttendanceService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly deploymentsService = inject(DeploymentsService);

  /** Page, page size, search, day and "Working for" live in the URL (`rosterPage`, `rosterQ`, `rosterDate`...). */
  readonly list = injectListState({
    pageSize: 10,
    prefix: 'roster',
    filters: { date: null as string | null, workingFor: '' },
  });

  /** Clients with deployments, for the "Working for" filter. */
  private readonly clientOptions = signal<DeploymentClientOption[]>([]);
  private clientOptionsRequested = false;
  readonly workingForOptions = computed(() => [
    { label: 'Everyone', value: '' },
    { label: 'Internal', value: WORKING_FOR_INTERNAL },
    ...this.clientOptions().map((client) => ({ label: client.name, value: client.id })),
  ]);

  readonly entries = signal<RosterEntry[]>([]);
  readonly totalRecords = signal(0);
  readonly rows = this.list.pageSize;
  readonly page = this.list.page;
  readonly isLoading = signal(false);

  /** Admins/superadmins see the whole roster, so only they get the employee
   *  search; a plain "user" gets just their own row and no search box. The
   *  backend resolves the role and returns it as `meta.viewerIsManager`. */
  readonly canSearch = signal(false);

  /** Future days have no attendance yet, so the picker and next-day step are capped at today. */
  readonly maxDate = this.startOfToday();
  /** The chosen day (`?rosterDate=YYYY-MM-DD`), today when unset or in the future. */
  readonly selectedDate = computed(() => {
    const value = this.list.filters().date;
    const date = value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : this.maxDate;
    return Number.isNaN(date.getTime()) || date > this.maxDate ? this.maxDate : date;
  });
  readonly emptyDescription = computed(() =>
    this.canSearch() && (this.list.search() || this.list.filters().workingFor)
      ? 'No employees match these filters. Try a different search or Working for.'
      : 'No one has clocked in for this day yet.',
  );
  readonly isToday = computed(() => this.isSameDay(this.selectedDate(), this.maxDate));
  private requestId = 0;
  private pendingRealtimeRefresh = false;

  constructor() {
    // Any change to the URL state (page, size, search, day) loads that page.
    effect(() => {
      this.list.query();
      this.selectedDate();
      untracked(() => this.fetchRoster());
    });

    // Only managers see everyone, so only they get the "Working for" filter.
    effect(() => {
      if (this.canSearch()) untracked(() => this.loadClientOptions());
    });
  }

  setWorkingFor(value: string | null): void {
    this.list.setFilter('workingFor', value ?? '');
  }

  onSearch(event: Event): void {
    this.list.setSearch((event.target as HTMLInputElement).value);
  }

  setDate(date: Date | null): void {
    if (!date) return;
    this.list.setFilter('date', this.isSameDay(date, this.maxDate) ? null : this.toDateParam(date));
  }

  ngOnInit(): void {

    fromEvent(this.document, 'visibilitychange')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (this.document.visibilityState !== 'visible' || !this.pendingRealtimeRefresh) return;
        this.pendingRealtimeRefresh = false;
        this.fetchRoster(true);
      });

    this.attendanceService.updates$
      .pipe(auditTime(500), takeUntilDestroyed(this.destroyRef))
      .subscribe((update) => {
        const selectedDate = this.toDateParam(this.selectedDate());
        const targeted = Boolean(update.affected?.length);
        const affectsSelectedDate = update.affected?.some(
          (target) => target.date === selectedDate,
        ) ?? false;
        if (!(targeted ? affectsSelectedDate : this.isToday())) return;
        if (this.document.visibilityState === 'visible') {
          this.fetchRoster(true);
          return;
        }
        this.pendingRealtimeRefresh = true;
      });
  }


  previousDay(): void {
    this.shiftDay(-1);
  }

  nextDay(): void {
    if (this.isToday()) return;
    this.shiftDay(1);
  }

  /** Re-fetch the current page (e.g. after the user punches in/out). */
  reload(): void {
    this.fetchRoster();
  }

  openEmployee(entry: RosterEntry): void {
    this.router.navigate(['/timekeeping/attendance', entry.employeeId], {
      queryParams: { date: this.toDateParam(this.selectedDate()) },
      // Identity for the detail header; the day-summary endpoint only returns times.
      state: { employee: entry },
    });
  }

  private loadClientOptions(): void {
    if (this.clientOptionsRequested) return;
    this.clientOptionsRequested = true;
    this.deploymentsService
      .getClientOptions()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (options) => this.clientOptions.set(options),
        error: (err: unknown) => {
          // The filter still offers Everyone and Internal.
          console.error('Error loading deployment clients:', err);
          this.clientOptionsRequested = false;
        },
      });
  }

  private shiftDay(deltaDays: number): void {
    const next = new Date(this.selectedDate().getTime() + deltaDays * DAY_MS);
    next.setHours(0, 0, 0, 0);
    this.setDate(next);
  }

  /** `silent` skips the loading overlay and keeps current data on failure — used
   *  by the background poll so the live refresh never flickers or blanks. */
  private fetchRoster(silent = false): void {
    const requestId = ++this.requestId;
    if (!silent) this.isLoading.set(true);

    this.attendanceService
      .getRoster({
        page: this.page(),
        limit: this.rows(),
        date: this.toDateParam(this.selectedDate()),
        search: this.list.search() || undefined,
        workingFor: this.list.filters().workingFor || undefined,
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (!silent) this.isLoading.set(false);
        }),
      )
      .subscribe({
        next: (res) => {
          if (requestId !== this.requestId) return;
          this.entries.set(res.data);
          this.totalRecords.set(res.meta.total);
          this.canSearch.set(res.meta.viewerIsManager);
        },
        error: (err: unknown) => {
          if (requestId !== this.requestId) return;
          console.error('Error loading attendance roster:', err);
          // A failed silent poll keeps the last good board on screen.
          if (!silent) {
            this.entries.set([]);
            this.totalRecords.set(0);
          }
        },
      });
  }

  /** Local YYYY-MM-DD so the day matches the company-timezone day on the server. */
  private toDateParam(date: Date): string {
    const year = date.getFullYear();
    const month = `${date.getMonth() + 1}`.padStart(2, '0');
    const day = `${date.getDate()}`.padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private isSameDay(a: Date, b: Date): boolean {
    return (
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate()
    );
  }

  private startOfToday(): Date {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    return date;
  }
}
