import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { EMPTY, of } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../../../../core/auth/auth.service';
import { DeploymentsService } from '../../../../core/deployments/deployments.service';
import { AttendanceEvent, DailyAttendanceSummary, WorkingFor } from '../models/attendance.model';
import { AttendanceService } from '../services/attendance.service';
import { Timesheet } from './timesheet';

const deployment = (id: string, name: string, clientId = 'client-1', clientName = 'Example Client'): WorkingFor => ({
  deploymentId: id,
  deploymentName: name,
  clientId,
  clientName,
});

const punch = (overrides: Partial<AttendanceEvent>): AttendanceEvent => ({
  id: 'event-1',
  employeeId: 'user-1',
  source: 'FIELD',
  eventType: 'FIELD_IN',
  origin: 'APP',
  timestamp: '2026-12-16T00:30:00.000Z',
  attendanceDate: '2026-12-16T00:00:00.000Z',
  latitude: null,
  longitude: null,
  deploymentId: null,
  voidedAt: null,
  voidReason: null,
  correctionId: null,
  createdAt: '2026-12-16T00:30:00.000Z',
  updatedAt: '2026-12-16T00:30:00.000Z',
  ...overrides,
} as AttendanceEvent);

const summaryOf = (overrides: Partial<DailyAttendanceSummary> = {}): DailyAttendanceSummary => ({
  date: '2026-12-16T00:00:00.000Z',
  firstIn: null,
  lastOut: null,
  billableHours: null,
  status: {
    status: 'present',
    schedule: null,
    source: 'default',
    isWorkingDay: true,
    isRestDay: false,
    isHoliday: false,
    isFlexible: false,
    expectedSource: 'OFFICE',
    expectedHours: 8,
    workedHours: null,
    lateMinutes: 0,
    shift: null,
  } as unknown as DailyAttendanceSummary['status'],
  workingFor: null,
  isWorkingForLocked: false,
  missingTimeOut: false,
  events: [],
  ...overrides,
});

const clockedIn = summaryOf({ firstIn: '2026-12-16T00:30:00.000Z', events: [punch({})] });

describe('Attendance page', () => {
  let fixture: ComponentFixture<Timesheet>;
  let root: HTMLElement;
  let onFix: PositionCallback;
  let onFixError: PositionErrorCallback;
  const clearWatch = vi.fn();
  const api = {
    updates$: EMPTY,
    getDailySummary: vi.fn(),
    getActiveDeployments: vi.fn(),
    getHistory: vi.fn(),
    getRoster: vi.fn(),
    recordEvent: vi.fn(),
  };
  const originalGeolocation = Object.getOwnPropertyDescriptor(navigator, 'geolocation');

  const render = (summary = summaryOf(), deployments: WorkingFor[] = []) => {
    api.getDailySummary.mockReturnValue(of(summary));
    api.getActiveDeployments.mockReturnValue(of(deployments));
    fixture = TestBed.createComponent(Timesheet);
    root = fixture.nativeElement;
    fixture.detectChanges();
  };
  const locate = () => {
    onFix({ coords: { latitude: 14.5995, longitude: 120.9842 } } as GeolocationPosition);
    fixture.detectChanges();
  };
  const button = (label: string) => {
    const match = [...document.querySelectorAll<HTMLButtonElement>('button')].find((el) => el.textContent?.trim() === label);
    if (!match) throw new Error(`No "${label}" button`);
    return match;
  };
  const click = (label: string) => {
    button(label).click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    vi.clearAllMocks();
    const page = { data: [], meta: { total: 0, page: 1, limit: 7, lastPage: 1 } };
    api.getHistory.mockReturnValue(of(page));
    api.getRoster.mockReturnValue(of(page));
    api.recordEvent.mockReturnValue(of(punch({})));
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        watchPosition: (success: PositionCallback, error: PositionErrorCallback) => {
          onFix = success;
          onFixError = error;
          return 7;
        },
        clearWatch,
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ display_name: 'Example Street, Manila' }) }),
    );

    TestBed.configureTestingModule({
      imports: [Timesheet],
      providers: [
        provideRouter([]),
        { provide: AttendanceService, useValue: api },
        { provide: AuthService, useValue: { currentUser: () => ({ id: 'user-1' }), isAdmin: () => false } },
        { provide: DeploymentsService, useValue: { getClientOptions: () => of([]) } },
      ],
    });
  });

  afterEach(() => {
    fixture.destroy();
    vi.unstubAllGlobals();
    if (originalGeolocation) Object.defineProperty(navigator, 'geolocation', originalGeolocation);
    else Reflect.deleteProperty(navigator, 'geolocation');
  });

  it('keeps Clock In off until there is a location, and stops watching when left', () => {
    render();
    expect(root.querySelector('h1')?.textContent).toContain('Attendance');
    expect(button('Clock In').disabled).toBe(true);

    locate();
    expect(button('Clock In').disabled).toBe(false);
    expect(root.querySelector('.gps')?.textContent).toContain('14.59950, 120.98420');

    fixture.destroy();
    expect(clearWatch).toHaveBeenCalledWith(7);
  });

  it('turns both punches off and says why when location is denied', () => {
    render(clockedIn);
    locate();
    expect(button('Clock Out').disabled).toBe(false);

    onFixError({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError);
    fixture.detectChanges();
    expect(root.querySelector('.gps')?.textContent).toContain('Location permission denied');
    expect(button('Clock In').disabled).toBe(true);
    expect(button('Clock Out').disabled).toBe(true);
  });

  it('resolves the address once for an unchanged position', async () => {
    render();
    locate();
    locate();
    await vi.waitFor(() => expect(fixture.componentInstance.locationLabel()).toBe('Example Street, Manila'));
    fixture.detectChanges();

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(root.querySelector('.gps')?.textContent).toContain('Example Street, Manila');
  });

  it('clocks in with two steps: pick a work type, then confirm', () => {
    render();
    locate();
    click('Clock In');
    expect(document.querySelector('.working-for')).toBeNull();

    click('Office');
    expect(api.recordEvent).not.toHaveBeenCalled();
    expect(document.querySelector('.confirm-action')?.textContent).toContain('Clock in: Office');

    click('Confirm Clock In');
    expect(api.recordEvent).toHaveBeenCalledTimes(1);
    expect(api.recordEvent).toHaveBeenCalledWith({ eventType: 'OFFICE_IN', latitude: 14.5995, longitude: 120.9842 });
  });

  it('makes a deployed person say who the day is for first, telling two deployments of one client apart', () => {
    render(summaryOf(), [
      deployment('dep-1', 'GIS support'),
      deployment('dep-2', 'Survey team'),
      deployment('dep-3', 'Drafting', 'client-2', 'Second Client'),
    ]);
    locate();
    click('Clock In');

    const options = [...document.querySelectorAll<HTMLElement>('.working-for-option')];
    expect(options.length).toBe(4);
    expect(options[1].textContent).toContain('GIS support');
    expect(options[2].textContent).toContain('Survey team');
    expect(options[3].querySelector('.working-for-detail')).toBeNull();
    expect(button('Field').disabled).toBe(true);

    options[2].querySelector('input')?.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    click('Field');
    click('Confirm Clock In');
    expect(api.recordEvent).toHaveBeenCalledWith(expect.objectContaining({ eventType: 'FIELD_IN', deploymentId: 'dep-2' }));
  });

  it('does not ask again once the first clock-in locked the day', () => {
    const workingFor = deployment('dep-1', 'GIS support');
    render({ ...clockedIn, workingFor, isWorkingForLocked: true }, [workingFor]);
    locate();
    click('Clock In');

    expect(document.querySelector('.working-for')).toBeNull();
    expect(document.querySelector('.working-for-locked')?.textContent).toContain('Example Client');
    click('Home');
    click('Confirm Clock In');
    expect(api.recordEvent.mock.calls[0][0]).not.toHaveProperty('deploymentId');
  });

  it('infers Clock Out from the last punch that counts', () => {
    render(
      summaryOf({
        firstIn: '2026-12-16T00:30:00.000Z',
        events: [
          punch({}),
          punch({ id: 'event-2', source: 'OFFICE', eventType: 'OFFICE_IN', voidedAt: '2026-12-16T02:00:00.000Z' }),
        ],
      }),
    );
    locate();
    click('Clock Out');
    expect(document.querySelector('.confirm-action')?.textContent).toContain('Clock out: Field');

    click('Confirm Clock Out');
    expect(api.recordEvent).toHaveBeenCalledWith(expect.objectContaining({ eventType: 'FIELD_OUT' }));
  });

  it('keeps Clock Out off before the first clock-in, and flags recent days without one', () => {
    api.getHistory.mockReturnValue(
      of({ data: [{ date: '2026-12-14T00:00:00.000Z', missingTimeOut: true }], meta: { total: 1, page: 1, limit: 7, lastPage: 1 } }),
    );
    render();
    locate();
    expect(button('Clock Out').disabled).toBe(true);
    expect(root.querySelector('.missing-time-out')?.textContent).toContain('2026-12-14 has no clock-out');
  });
});
