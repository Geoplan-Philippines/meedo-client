import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { AttendanceEvent } from '../../models/attendance.model';
import { AttendanceService } from '../../services/attendance.service';
import { CorrectionDialog } from './correction-dialog';

const savedCorrection = { id: 'correction-1', summary: 'Saved' };

const punch: AttendanceEvent = {
  id: 'event-1',
  employeeId: 'user-1',
  eventType: 'FIELD_IN',
  source: 'FIELD',
  origin: 'MANUAL',
  timestamp: '2026-06-25T00:00:00.000Z',
  latitude: null,
  longitude: null,
  attendanceDate: '2026-06-24T16:00:00.000Z',
  deploymentId: null,
  voidedAt: null,
  voidReason: null,
  correctionId: null,
} as unknown as AttendanceEvent;

describe('CorrectionDialog', () => {
  let fixture: ComponentFixture<CorrectionDialog>;
  let component: CorrectionDialog;
  const attendance = {
    getActiveDeployments: vi.fn(),
    requestCorrection: vi.fn(),
    createAdminCorrection: vi.fn(),
  };

  async function open(inputs: Record<string, unknown>): Promise<void> {
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    component.visible.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    attendance.getActiveDeployments.mockReset().mockReturnValue(of([]));
    attendance.requestCorrection.mockReset().mockReturnValue(of(savedCorrection));
    attendance.createAdminCorrection.mockReset().mockReturnValue(of(savedCorrection));

    await TestBed.configureTestingModule({
      imports: [CorrectionDialog],
      providers: [{ provide: AttendanceService, useValue: attendance }],
    }).compileComponents();

    fixture = TestBed.createComponent(CorrectionDialog);
    component = fixture.componentInstance;
  });

  it('asks for a missed clock-in at a Manila time and leaves "Working for" as recorded', async () => {
    await open({ mode: 'request' });
    component.form.patchValue({ eventType: 'FIELD_IN', date: '2026-06-25', time: '07:30', reason: 'Phone died' });
    fixture.detectChanges();

    component.submit();

    expect(attendance.requestCorrection).toHaveBeenCalledWith({
      kind: 'ADD_PUNCH',
      eventType: 'FIELD_IN',
      timestamp: '2026-06-24T23:30:00.000Z',
      reason: 'Phone died',
    });
    expect(component.visible()).toBe(false);
  });

  it('sends Internal as a null deployment when changing a day\'s "Working for"', async () => {
    await open({ mode: 'request', initialKind: 'CHANGE_ACCOUNT', initialDate: '2026-06-25' });
    component.form.patchValue({ workingFor: '__internal__', reason: 'Was at the office' });

    component.submit();

    expect(attendance.requestCorrection).toHaveBeenCalledWith({
      kind: 'CHANGE_ACCOUNT',
      attendanceDate: '2026-06-25',
      deploymentId: null,
      reason: 'Was at the office',
    });
  });

  it('opens on Void for an admin with a punch, and applies it for that employee', async () => {
    await open({ mode: 'admin', employeeId: 'user-1', targetEvent: punch });
    expect(component.form.controls.kind.value).toBe('VOID_PUNCH');
    component.form.patchValue({ reason: 'Duplicate tap' });

    component.submit();

    expect(attendance.createAdminCorrection).toHaveBeenCalledWith({
      kind: 'VOID_PUNCH',
      targetEventId: 'event-1',
      reason: 'Duplicate tap',
      employeeId: 'user-1',
    });
  });

  it('does not send without a reason', async () => {
    await open({ mode: 'request' });
    component.form.patchValue({ eventType: 'FIELD_IN', date: '2026-06-25', time: '07:30', reason: '' });

    component.submit();

    expect(attendance.requestCorrection).not.toHaveBeenCalled();
  });
});
