import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';

import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { ToastModule } from 'primeng/toast';
import { MessageService } from 'primeng/api';

import { Deployment, DeploymentClientOption } from '../../../core/deployments/deployment.model';
import { DeploymentsService } from '../../../core/deployments/deployments.service';
import { injectListState } from '../../../shared/data/url-list-state';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { PageLayout } from '../../../shared/ui/page-layout/page-layout';
import { StatItem, StatStrip } from '../../../shared/ui/stat-strip/stat-strip';
import { apiErrorMessage } from '../../../shared/utils/api-error.utils';
import { downloadBlob, filenameFromDisposition } from '../../../shared/utils/download-blob';
import { manilaDateKey } from '../attendance/shared/attendance-punch.util';
import {
  DEPLOYMENT_DAY_MARK_LABELS,
  DEPLOYMENT_DAY_MARK_TONE,
  DeploymentDayMark,
  DeploymentReport as DeploymentReportData,
  DeploymentReportFormat,
  DeploymentReportPerson,
  DeploymentReportQuery,
  MAX_REPORT_DAYS,
} from './models/deployment-report.model';
import { DeploymentReportService } from './services/deployment-report.service';
import { MatchText } from '../../../shared/ui/match-text/match-text';

const DAY_MS = 24 * 60 * 60 * 1000;
const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;

const FORMAT_LABELS: Record<DeploymentReportFormat, string> = { pdf: 'PDF', xlsx: 'Excel' };

/**
 * Deployment report: for one client and date range, each deployed person's
 * days and approved timesheet hours, day by day against attendance.
 * Owners and admins only; downloads are recorded in the audit log.
 */
@Component({
  selector: 'app-deployment-report',
  imports: [
    MatchText,
    PageLayout,
    StatStrip,
    EmptyState,
    TableModule,
    ButtonModule,
    SelectModule,
    DatePickerModule,
    MessageModule,
    ToastModule,
    FormsModule,
    DatePipe,
  ],
  providers: [MessageService],
  templateUrl: './deployment-report.html',
  styleUrl: './deployment-report.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeploymentReport {
  private readonly reportService = inject(DeploymentReportService);
  private readonly deploymentsService = inject(DeploymentsService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly defaultRange = currentMonthRange();

  /** Filters live in the URL so a report can be reloaded or shared with another admin. */
  readonly list = injectListState({
    filters: {
      clientId: '',
      deploymentId: '',
      employeeId: '',
      from: this.defaultRange.from,
      to: this.defaultRange.to,
    },
  });

  protected readonly maxDays = MAX_REPORT_DAYS;

  readonly clientOptions = signal<DeploymentClientOption[]>([]);
  readonly isLoadingClients = signal(true);
  readonly deployments = signal<Deployment[]>([]);
  readonly report = signal<DeploymentReportData | null>(null);
  readonly isLoading = signal(false);
  readonly loadError = signal<string | null>(null);
  readonly exporting = signal<DeploymentReportFormat | null>(null);

  readonly fromDate = computed(() => toLocalDate(this.list.filters().from));
  readonly toDate = computed(() => toLocalDate(this.list.filters().to));

  /** Why the current range can't be reported on, or null when it can. */
  readonly rangeError = computed(() => {
    const { from, to } = this.list.filters();
    if (!CALENDAR_DATE.test(from) || !CALENDAR_DATE.test(to)) return 'Choose a start and an end date.';
    const days = daysBetween(from, to) + 1;
    if (days < 1) return 'The end date is before the start date.';
    if (days > MAX_REPORT_DAYS) return `Choose a range of ${MAX_REPORT_DAYS} days or less (this one is ${days}).`;
    return null;
  });

  /** The API query, or null while a client or a valid range is missing. */
  readonly query = computed((): DeploymentReportQuery | null => {
    const { clientId, deploymentId, from, to } = this.list.filters();
    if (!clientId || this.rangeError()) return null;
    return { clientId, deploymentId: deploymentId || null, from, to };
  });

  readonly deploymentOptions = computed(() => [
    { label: 'All deployments', value: '' },
    ...this.deployments().map((deployment) => ({
      label: deployment.isArchived ? `${deployment.name} (archived)` : deployment.name,
      value: deployment.id,
    })),
  ]);

  readonly employeeOptions = computed(() => [
    { label: 'Everyone', value: '' },
    ...(this.report()?.people ?? []).map((person) => ({ label: person.employee.name, value: person.employee.id })),
  ]);

  /** People shown: all of them, or the one chosen in the Employee filter. */
  readonly people = computed(() => {
    const people = this.report()?.people ?? [];
    const employeeId = this.list.filters().employeeId;
    return employeeId ? people.filter((person) => person.employee.id === employeeId) : people;
  });

  readonly totals = computed(() => {
    const report = this.report();
    if (!report) return null;
    if (!this.list.filters().employeeId) return report.totals;
    return this.people()[0]?.summary ?? null;
  });

  readonly stats = computed((): StatItem[] => {
    const totals = this.totals();
    if (!totals) return [];
    return [
      { label: 'Verified days', value: totals.verifiedDays, tone: 'success' },
      { label: 'Days to review', value: totals.reviewDays, tone: totals.reviewDays > 0 ? 'warning' : undefined },
      { label: 'Counted hours', value: formatHours(totals.hours.total) },
      { label: 'Regular', value: formatHours(totals.hours.regular) },
      { label: 'Overtime', value: formatHours(totals.hours.overtime) },
      { label: 'Night differential', value: formatHours(totals.hours.nightDifferential) },
      { label: 'Rest day', value: formatHours(totals.hours.restDay) },
    ];
  });

  readonly deploymentsCovered = computed(() => {
    const report = this.report();
    if (!report) return '';
    const deploymentId = this.list.filters().deploymentId;
    const shown = deploymentId ? report.deployments.filter((d) => d.id === deploymentId) : report.deployments;
    return shown.map((d) => d.name).join(', ');
  });

  readonly emptyDescription = computed(() => {
    if (this.list.filters().employeeId) return 'This person has no client days in this range.';
    return 'No one deployed to this client has client days in this range.';
  });

  private reportRequestId = 0;
  private deploymentsRequestId = 0;

  constructor() {
    this.loadClientOptions();

    effect(() => {
      const clientId = this.list.filters().clientId;
      untracked(() => this.loadDeployments(clientId));
    });

    effect(() => {
      const query = this.query();
      untracked(() => this.loadReport(query));
    });
  }

  setClient(clientId: string | null): void {
    this.list.setFilters({ clientId: clientId ?? '', deploymentId: '', employeeId: '' });
  }

  setDeployment(deploymentId: string | null): void {
    this.list.setFilters({ deploymentId: deploymentId ?? '', employeeId: '' });
  }

  setEmployee(employeeId: string | null): void {
    this.list.setFilter('employeeId', employeeId ?? '');
  }

  setFrom(date: Date | null): void {
    this.list.setFilter('from', date ? toCalendarKey(date) : '');
  }

  setTo(date: Date | null): void {
    this.list.setFilter('to', date ? toCalendarKey(date) : '');
  }

  download(format: DeploymentReportFormat): void {
    const query = this.query();
    if (!query || this.exporting()) return;
    const employeeId = this.list.filters().employeeId;

    this.exporting.set(format);
    this.reportService
      .exportReport({ ...query, employeeId: employeeId || null }, format)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.exporting.set(null)),
      )
      .subscribe({
        next: (response) => {
          if (!response.body) return;
          const filename =
            filenameFromDisposition(response.headers.get('content-disposition')) ??
            `deployment-report-${query.from}-to-${query.to}.${format}`;
          downloadBlob(response.body, filename);
          this.messageService.add({
            severity: 'success',
            summary: `${FORMAT_LABELS[format]} exported`,
            detail: 'The download is recorded in the audit log.',
          });
        },
        error: (err: unknown) =>
          this.messageService.add({
            severity: 'error',
            summary: `${FORMAT_LABELS[format]} not exported`,
            detail: apiErrorMessage(err, 'Try again.'),
          }),
      });
  }

  markLabel(mark: DeploymentDayMark): string {
    return DEPLOYMENT_DAY_MARK_LABELS[mark];
  }

  markClass(mark: DeploymentDayMark): string {
    return DEPLOYMENT_DAY_MARK_TONE[mark];
  }

  personLabel(person: DeploymentReportPerson): string {
    return person.employee.employeeCode ? `${person.employee.name} (${person.employee.employeeCode})` : person.employee.name;
  }

  hours(value: number | null): string {
    return value === null ? '—' : formatHours(value);
  }

  private loadClientOptions(): void {
    this.deploymentsService
      .getClientOptions()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isLoadingClients.set(false)),
      )
      .subscribe({
        next: (options) => {
          this.clientOptions.set(options);
          // One client is the common case; open its report straight away.
          if (options.length === 1 && !this.list.filters().clientId) this.setClient(options[0].id);
        },
        error: (err: unknown) =>
          this.messageService.add({
            severity: 'error',
            summary: 'Clients not loaded',
            detail: apiErrorMessage(err, 'Reload the page to try again.'),
          }),
      });
  }

  private loadDeployments(clientId: string): void {
    const requestId = ++this.deploymentsRequestId;
    this.deployments.set([]);
    if (!clientId) return;
    this.deploymentsService
      .getDeployments({ clientId, includeArchived: true })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (deployments) => {
          if (requestId === this.deploymentsRequestId) this.deployments.set(deployments);
        },
        error: (err: unknown) => {
          if (requestId !== this.deploymentsRequestId) return;
          this.messageService.add({
            severity: 'error',
            summary: 'Deployments not loaded',
            detail: apiErrorMessage(err, 'The report still covers every deployment.'),
          });
        },
      });
  }

  private loadReport(query: DeploymentReportQuery | null): void {
    const requestId = ++this.reportRequestId;
    this.loadError.set(null);
    if (!query) {
      this.report.set(null);
      this.isLoading.set(false);
      return;
    }
    this.isLoading.set(true);
    this.reportService
      .getReport(query)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (requestId === this.reportRequestId) this.isLoading.set(false);
        }),
      )
      .subscribe({
        next: (report) => {
          if (requestId === this.reportRequestId) this.report.set(report);
        },
        error: (err: unknown) => {
          if (requestId !== this.reportRequestId) return;
          this.report.set(null);
          this.loadError.set(apiErrorMessage(err, 'The report could not be loaded. Try again.'));
        },
      });
  }
}

function formatHours(value: number): string {
  return value.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** First and last day of the current month in Manila, as `YYYY-MM-DD`. */
function currentMonthRange(): { from: string; to: string } {
  const [year, month] = manilaDateKey().split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  return { from: `${year}-${pad(month)}-01`, to: `${year}-${pad(month)}-${pad(lastDay)}` };
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** A `YYYY-MM-DD` key as a local-midnight Date for the date picker. */
function toLocalDate(key: string): Date | null {
  if (!CALENDAR_DATE.test(key)) return null;
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function toCalendarKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
