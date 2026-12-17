import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { ButtonModule } from 'primeng/button';

import { WorkingFor } from '../../attendance/models/attendance.model';
import { WorkingForBadge } from '../../attendance/shared/working-for-badge';
import { TimesheetEntryStatus, TimesheetWorkType } from '../models/timesheet.model';

/** One day of the loaded week. */
export interface MobileDay {
  /** `YYYY-MM-DD`. */
  readonly key: string;
  /** "Mon". */
  readonly weekday: string;
  /** "14". */
  readonly dayNumber: string;
  /** "Mon, Dec 14". */
  readonly label: string;
  readonly total: number;
  readonly isToday: boolean;
  readonly isFuture: boolean;
  /** The client the day was worked for; null for Internal. */
  readonly workingFor: WorkingFor | null;
}

/** One logged entry, ready to show. */
export interface MobileDayEntry {
  readonly id: string;
  /** `YYYY-MM-DD`. */
  readonly date: string;
  readonly projectId: string | null;
  readonly projectName: string;
  readonly clientName: string;
  readonly workOrder: string;
  readonly ticketNumber: number | null;
  readonly hours: number;
  readonly workType: TimesheetWorkType;
  readonly isOvertime: boolean;
  readonly isNightDifferential: boolean;
  readonly status: TimesheetEntryStatus;
  readonly task: string;
  readonly rejectionReason: string | null;
  /** False when a tap has nothing to open: the row already shows all there is. */
  readonly canOpen: boolean;
}

/** A project added to the week that has no hours yet. */
export interface MobileDayProject {
  readonly id: string;
  readonly name: string;
}

const STATUS_LABEL: Record<TimesheetEntryStatus, string> = {
  DRAFT: 'Draft',
  SUBMITTED: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};

/** Regular time is the default, so only the exceptions get a chip. */
const WORK_TYPE_LABEL: Partial<Record<TimesheetWorkType, string>> = {
  REST_DAY: 'Rest day',
  LEAVE: 'Leave',
  OFFSET: 'Offset',
};

/**
 * The weekly timesheet below 768px: pick a day, read its entries as rows, log
 * hours from a bar docked above the tab bar. The parent owns the data and the
 * dialogs; desktop keeps the week matrix.
 */
@Component({
  selector: 'app-timesheet-mobile-day',
  imports: [NgTemplateOutlet, ButtonModule, WorkingForBadge],
  templateUrl: './timesheet-mobile-day.html',
  styleUrl: './timesheet-mobile-day.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'ds-phone-only' },
})
export class TimesheetMobileDay {
  readonly days = input.required<readonly MobileDay[]>();
  /** Every entry of the week; the view filters to the selected day. */
  readonly entries = input.required<readonly MobileDayEntry[]>();
  readonly selectedKey = input.required<string>();
  readonly emptyProjects = input<readonly MobileDayProject[]>([]);
  /** Entry opened from a link, highlighted in its day. */
  readonly targetEntryId = input<string | null>(null);
  readonly locked = input(false);
  readonly loading = input(false);
  readonly submitting = input(false);
  readonly draftCount = input(0);

  readonly daySelected = output<string>();
  readonly entryOpened = output<MobileDayEntry>();
  readonly projectOpened = output<string>();
  /** The day to log hours for, `YYYY-MM-DD`. */
  readonly logHours = output<string>();
  readonly submitWeek = output<void>();

  protected readonly selectedDay = computed(() => this.days().find((day) => day.key === this.selectedKey()) ?? null);
  protected readonly dayEntries = computed(() => this.entries().filter((entry) => entry.date === this.selectedKey()));
  protected readonly canLog = computed(() => !this.locked() && !this.loading() && !(this.selectedDay()?.isFuture ?? true));
  protected readonly canSubmit = computed(() => !this.locked() && this.draftCount() > 0);
  protected readonly openProjects = computed(() => (this.canLog() ? this.emptyProjects() : []));

  protected hoursLabel(hours: number): string {
    return hours > 0 ? `${Number(hours.toFixed(2))}h` : '—';
  }

  protected dayAriaLabel(day: MobileDay): string {
    const parts = [day.label, day.total > 0 ? `${this.hoursLabel(day.total)} logged` : 'no hours'];
    if (day.isToday) parts.push('today');
    if (day.workingFor) parts.push(`worked for ${day.workingFor.clientName}`);
    return parts.join(', ');
  }

  protected statusLabel(status: TimesheetEntryStatus): string {
    return STATUS_LABEL[status];
  }

  protected workTypeLabel(workType: TimesheetWorkType): string | null {
    return WORK_TYPE_LABEL[workType] ?? null;
  }
}
