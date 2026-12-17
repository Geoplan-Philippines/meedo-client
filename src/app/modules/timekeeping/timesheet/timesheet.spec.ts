import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { PaginatedApiResponse } from '../../../shared/interface/paginated-response.interface';
import { TimesheetEntry, TimesheetEntryPayload, TimesheetPeriodLock, TimesheetProject } from './models/timesheet.model';
import { Timesheet } from './timesheet';
import { TimesheetService } from './services/timesheet.service';
import { AttendanceService } from '../attendance/services/attendance.service';
import { AttendanceHistoryParams } from '../attendance/models/attendance.model';

/** Attendance for the week: the first day was worked for a client, the rest are Internal. */
const attendanceHistory = (params: AttendanceHistoryParams) =>
  of({
    data: [
      {
        date: new Date(`${params.fromDate}T00:00:00+08:00`).toISOString(),
        workingFor: { deploymentId: 'dep-1', deploymentName: 'GIS support', clientId: 'client-1', clientName: 'Manila Electric Company' },
      },
      { date: new Date(`${params.toDate}T00:00:00+08:00`).toISOString(), workingFor: null },
    ],
    meta: { total: 2, page: 1, limit: 7, lastPage: 1 },
  });

const emptyEntries: PaginatedApiResponse<TimesheetEntry> = {
  statusCode: 200,
  message: 'ok',
  data: [],
  meta: { total: 0, page: 1, limit: 50, lastPage: 1 },
};

const projects: TimesheetProject[] = [
  { id: 'project-1', customerName: 'Geoplan Internal Operations', workOrderNumber: 'WO-001', status: 'Open', displayName: 'Geoplan Internal Operations — WO-001' },
];

const unlocked: TimesheetPeriodLock = {
  id: null,
  organizationId: 'org-1',
  periodStart: '2026-06-22',
  periodEnd: '2026-06-28',
  isLocked: false,
  lockedAt: null,
  lockedByMemberId: null,
  lockedBy: null,
  unlockedAt: null,
  unlockedByMemberId: null,
  unlockedBy: null,
  unlockReason: null,
  createdAt: null,
  updatedAt: null,
};

describe('Timesheet', () => {
  let fixture: ComponentFixture<Timesheet>;
  let component: Timesheet;
  let createCalls: number;
  let entriesData: TimesheetEntry[];

  beforeEach(async () => {
    createCalls = 0;
    entriesData = [];

    await TestBed.configureTestingModule({
      imports: [Timesheet],
      providers: [
        { provide: AttendanceService, useValue: { getHistory: attendanceHistory } },
        {
          provide: TimesheetService,
          useValue: {
            getEntries: () => of({ ...emptyEntries, data: entriesData }),
            searchProjects: () => of({ ...emptyEntries, data: projects }),
            getPeriodLock: () => of(unlocked),
            createEntry: (payload: TimesheetEntryPayload) => {
              createCalls += 1;
              const entry = {
                id: 'entry-1',
                organizationId: 'org-1',
                userId: 'user-1',
                projectId: payload.projectId ?? null,
                workDate: payload.workDate,
                hours: payload.hours,
                location: payload.location ?? 'OFC - DW',
                workType: payload.workType ?? 'REGULAR',
                task: payload.task ?? payload.description ?? 'Example task',
                isOvertime: payload.isOvertime ?? false,
                isNightDifferential: payload.isNightDifferential ?? false,
                status: 'DRAFT',
                createdAt: '2026-06-22T00:00:00.000Z',
                updatedAt: '2026-06-22T00:00:00.000Z',
              } satisfies TimesheetEntry;
              entriesData = [...entriesData, entry];
              return of(entry);
            },
            updateEntry: () => of({}),
            deleteEntry: () => of({}),
            submitWeek: () => of({ submittedCount: 1, entries: [] }),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Timesheet);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('renders without loading every project; row names come from the week\'s entries', () => {
    expect(component).toBeTruthy();
    expect(component.projects()).toEqual([]);
  });

  it('marks client days on the week header, and only those', () => {
    fixture.detectChanges();
    const headers = [...fixture.nativeElement.querySelectorAll('th.col-day')] as HTMLElement[];
    expect(headers[0].textContent).toContain('Manila Electric Company');
    expect(headers.slice(1).some((header) => header.querySelector('app-working-for-badge'))).toBe(false);
  });

  it('adds a project row and a new entry from the cell modal', () => {
    component.openAddProjectModal();
    component.onAddProjectChange(projects[0]);
    component.confirmAddProject();

    expect(component.tableProjectIds()).toEqual(['project-1']);

    const day = component.weekDays()[0];
    component.openEntryCellModal('project-1', day);
    const modal = component.cellModal();
    if (modal) {
      component.patchModalRow(modal.rows[0].localId, { hours: 8, task: 'Inspection' });
    }
    component.closeCellModal(true);

    expect(component.entries().length).toBe(1);
    expect(component.entries()[0].projectId).toBe('project-1');
  });

  it('adds a second task row to the same project/day cell without duplicating the first', () => {
    component.openAddProjectModal();
    component.onAddProjectChange(projects[0]);
    component.confirmAddProject();

    const day = component.weekDays()[0];
    component.openEntryCellModal('project-1', day);
    let modal = component.cellModal();
    if (modal) {
      component.patchModalRow(modal.rows[0].localId, { hours: 3, task: 'Site inspection' });
    }
    component.closeCellModal(true);

    expect(component.entries().length).toBe(1);
    expect(createCalls).toBe(1);

    component.openEntryCellModal('project-1', day);
    modal = component.cellModal();
    expect(modal?.rows.length).toBe(1);
    expect(modal?.rows[0].hours).toBe(3);

    component.addModalRow();
    modal = component.cellModal();
    expect(modal?.rows.length).toBe(2);
    if (modal) {
      component.patchModalRow(modal.rows[1].localId, { hours: 5, task: 'Report writing' });
    }
    component.closeCellModal(true);

    expect(createCalls).toBe(2);
    expect(component.entries().length).toBe(2);
    const cellEntries = component.entriesForCell('project-1', day);
    expect(component.cellHoursTotal(cellEntries)).toBe(8);
  });

  it('keeps the phone day inside the loaded week', () => {
    component.onWeekChange(new Date(2026, 5, 24));
    expect(component.selectedDayKey()).toBe('2026-06-24');

    component.selectedDate.set(new Date(2026, 5, 10));
    expect(component.selectedDayKey()).toBe('2026-06-08');
  });

  it('does not add a project row when the period is locked', () => {
    component.isLocked.set(true);
    component.openAddProjectModal();
    component.onAddProjectChange(projects[0]);
    component.confirmAddProject();

    expect(component.tableProjectIds()).toEqual([]);
  });

  it('shows validation by not saving invalid hours', () => {
    component.openAddProjectModal();
    component.onAddProjectChange(projects[0]);
    component.confirmAddProject();

    const day = component.weekDays()[0];
    component.openEntryCellModal('project-1', day);
    const modal = component.cellModal();
    if (modal) {
      component.patchModalRow(modal.rows[0].localId, { hours: 25, task: 'Inspection' });
    }
    component.closeCellModal(true);

    expect(createCalls).toBe(0);
  });
});
