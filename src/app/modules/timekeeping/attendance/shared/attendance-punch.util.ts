import {
  AttendanceCorrectionKind,
  AttendanceCorrectionStatus,
  AttendanceEvent,
  AttendanceEventType,
  AttendanceOrigin,
  ManualEventType,
} from '../models/attendance.model';

const COMPANY_TIMEZONE = 'Asia/Manila';

/** `YYYY-MM-DD` of an instant in company time (attendance days are Asia/Manila days). */
export function manilaDateKey(instant: string | Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: COMPANY_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(typeof instant === 'string' ? new Date(instant) : instant);
}

export const EVENT_TYPE_LABELS: Record<AttendanceEventType, string> = {
  OFFICE_ACCESS: 'Door tap',
  OFFICE_IN: 'Office in',
  OFFICE_OUT: 'Office out',
  FIELD_IN: 'Field in',
  FIELD_OUT: 'Field out',
  WFH_IN: 'WFH in',
  WFH_OUT: 'WFH out',
};

export const ORIGIN_LABELS: Record<AttendanceOrigin, string> = {
  BIOMETRICS: 'Door device',
  MANUAL: 'App',
  CORRECTION: 'Correction',
  AUTO: 'Automatic time-out (legacy)',
};

/** Punch types a correction can add, in the order the form lists them. */
export const MANUAL_EVENT_OPTIONS: readonly { value: ManualEventType; label: string }[] = [
  { value: 'OFFICE_IN', label: 'Office in' },
  { value: 'OFFICE_OUT', label: 'Office out' },
  { value: 'FIELD_IN', label: 'Field in' },
  { value: 'FIELD_OUT', label: 'Field out' },
  { value: 'WFH_IN', label: 'WFH in' },
  { value: 'WFH_OUT', label: 'WFH out' },
];

export function isClockIn(eventType: AttendanceEventType): boolean {
  return eventType === 'OFFICE_IN' || eventType === 'FIELD_IN' || eventType === 'WFH_IN';
}

export function isVoided(event: AttendanceEvent): boolean {
  return event.voidedAt !== null && event.voidedAt !== undefined;
}

export const CORRECTION_KIND_LABELS: Record<AttendanceCorrectionKind, string> = {
  ADD_PUNCH: 'Add a missed punch',
  VOID_PUNCH: 'Void a punch',
  CHANGE_ACCOUNT: 'Change "Working for"',
};

export const CORRECTION_STATUS_LABELS: Record<AttendanceCorrectionStatus, string> = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
};

/** Chip tone (theme tokens) per correction status. */
export const CORRECTION_STATUS_TONE: Record<AttendanceCorrectionStatus, string> = {
  PENDING: 'bg-muted-warning text-muted-warning-foreground',
  APPROVED: 'bg-muted-success text-muted-success-foreground',
  REJECTED: 'bg-muted-destructive text-muted-destructive-foreground',
  CANCELLED: 'bg-badge-neutral text-badge-neutral-foreground',
};
