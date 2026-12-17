import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { AttendanceRecord } from '../models/attendance.model';
import { manilaDateKey } from './attendance-punch.util';
import { MissingTimeOutFlag } from './missing-time-out-flag';
import { WorkingForBadge } from './working-for-badge';

/**
 * One row per attendance day, newest first: times, clocked hours, who the day
 * was for, and the Missing time-out flag. Picking a day emits its `YYYY-MM-DD`.
 */
@Component({
  selector: 'app-recent-days',
  imports: [DatePipe, WorkingForBadge, MissingTimeOutFlag],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <table class="recent-days">
      <caption class="sr-only">{{ caption() }}</caption>
      <thead>
        <tr>
          <th scope="col">Day</th>
          <th scope="col">First in</th>
          <th scope="col">Last out</th>
          <th scope="col" class="num">Hours</th>
          <th scope="col">Working for</th>
        </tr>
      </thead>
      <tbody>
        @for (day of days(); track day.id) {
          <tr [class.recent-days__row--selected]="dayKey(day) === selectedDate()">
            <td>
              <button
                type="button"
                class="day-link"
                [attr.aria-current]="dayKey(day) === selectedDate() ? 'date' : null"
                (click)="daySelected.emit(dayKey(day))"
              >{{ day.date | date: 'EEE, MMM d' : '+0800' }}</button>
            </td>
            <td class="ds-mono">{{ day.firstIn ? (day.firstIn | date: 'h:mm a' : '+0800') : '—' }}</td>
            <td [class.ds-mono]="!day.missingTimeOut">
              @if (day.missingTimeOut) {
                <app-missing-time-out-flag />
              } @else {
                {{ day.lastOut ? (day.lastOut | date: 'h:mm a' : '+0800') : '—' }}
              }
            </td>
            <td class="num ds-mono">{{ day.billableHours ?? '—' }}</td>
            <td><app-working-for-badge [workingFor]="day.workingFor" /></td>
          </tr>
        } @empty {
          <tr>
            <td colspan="5" class="empty">No attendance in this period.</td>
          </tr>
        }
      </tbody>
    </table>
  `,
  styles: `
    :host { display: block; overflow-x: auto; }
    .recent-days { width: 100%; border-collapse: collapse; font-size: 0.8125rem; }
    .recent-days th {
      padding: 0.5rem 0.75rem;
      text-align: left;
      font-weight: 600;
      color: var(--text-heading);
      border-bottom: 1px solid var(--border);
      white-space: nowrap;
    }
    .recent-days td {
      padding: 0.5rem 0.75rem;
      color: var(--text-body);
      border-bottom: 1px solid var(--divider);
      white-space: nowrap;
    }
    .num { text-align: right; }
    .recent-days__row--selected td { background: var(--selected); }
    .day-link {
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      font-weight: 500;
      color: var(--text-heading);
      cursor: pointer;
    }
    .day-link:hover { text-decoration: underline; }
    .day-link:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; border-radius: var(--radius); }
    .empty { color: var(--text-muted); }
    @media (max-width: 767.98px) { .day-link { min-height: 2.75rem; } }
  `,
})
export class RecentDays {
  readonly days = input<AttendanceRecord[]>([]);
  /** The day on screen, `YYYY-MM-DD`, highlighted in the list. */
  readonly selectedDate = input<string | null>(null);
  readonly caption = input('Recent attendance days');
  readonly daySelected = output<string>();

  protected dayKey(day: AttendanceRecord): string {
    return manilaDateKey(day.date);
  }
}
