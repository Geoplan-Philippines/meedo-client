import { ApiResponse } from '../../../../shared/interface/api-response.interface';
import {
  PaginatedApiResponse,
  PaginationMeta,
} from '../../../../shared/interface/paginated-response.interface';

export interface RecognitionResult {
  matched: boolean;
  similarity: number;
  threshold: number;
}

export type RecognizeResponse = ApiResponse<RecognitionResult>;

/* ─── Attendance management ─────────────────────────────── */

export type AttendanceSource = 'OFFICE' | 'FIELD' | 'WFH';

export type AttendanceEventType =
  | 'OFFICE_ACCESS'
  | 'OFFICE_IN'
  | 'OFFICE_OUT'
  | 'FIELD_IN'
  | 'FIELD_OUT'
  | 'WFH_IN'
  | 'WFH_OUT';

/** Event types an employee may punch from the web app (OFFICE_ACCESS is biometric-only). */
export type ManualEventType =
  | 'OFFICE_IN'
  | 'OFFICE_OUT'
  | 'FIELD_IN'
  | 'FIELD_OUT'
  | 'WFH_IN'
  | 'WFH_OUT';

/** Where the work happened, as chosen in the Work Type dialog. */
export type WorkType = 'HOME' | 'OFFICE' | 'FIELD';

/** How a punch was recorded. AUTO is the retired automatic time-out (old rows only). */
export type AttendanceOrigin = 'BIOMETRICS' | 'MANUAL' | 'CORRECTION' | 'AUTO';

export interface AttendanceEvent {
  id: string;
  employeeId: string;
  source: AttendanceSource;
  eventType: AttendanceEventType;
  origin: AttendanceOrigin;
  timestamp: string;
  /** The attendance day this punch belongs to (an overnight clock-out keeps its clock-in's day). */
  attendanceDate: string;
  latitude: number | null;
  longitude: number | null;
  /** "Working for" chosen on an app clock-in. */
  deploymentId: string | null;
  /** Set when an admin voided the punch; voided punches don't count. */
  voidedAt: string | null;
  voidReason: string | null;
  correctionId: string | null;
  createdAt: string;
  updatedAt: string;
}

/** The client deployment a day is charged to. A day with none is Internal. */
export interface WorkingFor {
  deploymentId: string;
  deploymentName: string;
  clientId: string;
  clientName: string;
}

/** "Internal" or the client's name. */
export function workingForLabel(workingFor: WorkingFor | null | undefined): string {
  return workingFor ? workingFor.clientName : 'Internal';
}

/**
 * How a day reads against its weekly schedule (from attendance settings):
 * a rest day, a holiday, an on-time or late working day, an absence, or a day
 * with no schedule resolved for the employee (`present_unscheduled` once they
 * time in anyway; it counts as Present on the board and is never late).
 */
export type AttendanceStatus =
  | 'no_schedule'
  | 'present_unscheduled'
  | 'holiday'
  | 'rest_day'
  | 'upcoming'
  | 'absent'
  | 'late'
  | 'present';

/** Which layer of the org-default -> team -> employee hierarchy resolved the schedule. */
export type AssignmentSource = 'employee' | 'team' | 'organization-default' | 'none';

/** Schedule-derived grade for a single attendance day, layered onto the raw record. */
export interface AttendanceDayStatus {
  status: AttendanceStatus;
  schedule: { id: string; name: string; isDefault: boolean } | null;
  source: AssignmentSource;
  isWorkingDay: boolean | null;
  isRestDay: boolean | null;
  isHoliday: boolean;
  isFlexible: boolean;
  expectedSource: AttendanceSource | null;
  expectedHours: number;
  workedHours: number | null;
  /** Minutes past shift start + grace on a fixed shift; 0 when on time or flexible. */
  lateMinutes: number;
  shift: { id: string; name: string; startTime: string; endTime: string } | null;
}

/** Materialized daily attendance (first-in / last-out / billable hours) plus its schedule grade. */
export interface AttendanceRecord {
  id: string;
  employeeId: string;
  date: string;
  firstIn: string | null;
  lastOut: string | null;
  billableHours: number | null;
  status: AttendanceDayStatus;
  workingFor: WorkingFor | null;
  /** Open for more than 16 hours without a clock-out. */
  missingTimeOut: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Computed view of a single day plus its schedule grade and underlying ordered timeline. */
export interface DailyAttendanceSummary {
  date: string;
  firstIn: string | null;
  lastOut: string | null;
  billableHours: number | null;
  status: AttendanceDayStatus;
  workingFor: WorkingFor | null;
  /** True once an app clock-in set the day's account; later clock-ins reuse it. */
  isWorkingForLocked: boolean;
  missingTimeOut: boolean;
  /** Every punch of the day, voided ones included (marked by `voidedAt`). */
  events: AttendanceEvent[];
}

export interface AttendanceRealtimeUpdate {
  reasons: Array<'biometric' | 'manual' | 'correction'>;
  affected?: AttendanceUpdateTarget[];
  timestamp: string;
}

export interface AttendanceUpdateTarget {
  employeeId: string;
  date: string;
}

export interface RecordAttendanceEventPayload {
  eventType: ManualEventType;
  latitude?: number;
  longitude?: number;
  /** Clock-ins only: a deployment id, null for Internal, omitted when the person has no deployments. */
  deploymentId?: string | null;
}

export interface AttendanceHistoryParams {
  page: number;
  limit: number;
  fromDate?: string;
  toDate?: string;
}

export type RecordEventResponse = ApiResponse<AttendanceEvent>;
export type DailySummaryResponse = ApiResponse<DailyAttendanceSummary>;
export type AttendanceHistoryResponse = PaginatedApiResponse<AttendanceRecord>;

/* ─── Org-wide roster (owners/admins) ───────────────────── */

/** One employee's computed attendance for a day on the org roster. */
export interface RosterEntry {
  employeeId: string;
  name: string | null;
  email: string;
  employeeCode: string | null;
  department: string | null;
  firstIn: string | null;
  lastOut: string | null;
  clockedHours: number | null;
  status: AttendanceDayStatus;
  workingFor: WorkingFor | null;
  missingTimeOut: boolean;
}

/** Roster "Working for" filter: everyone, Internal only, or one client's id. */
export const WORKING_FOR_INTERNAL = 'internal';

export interface RosterParams {
  page: number;
  limit: number;
  date?: string;
  search?: string;
  /** `internal` or a client id. */
  workingFor?: string;
}

/** Roster meta carries `viewerIsManager` so members can hide the employee search. */
export interface RosterMeta extends PaginationMeta {
  viewerIsManager: boolean;
}

export interface RosterResponse extends ApiResponse<RosterEntry[]> {
  meta: RosterMeta;
}

/* ─── Admin attendance board ─────────────────────────────── */

/** Coarse status buckets the board summarizes and filters by. */
export type BoardStatusFilter = 'present' | 'late' | 'absent' | 'upcoming' | 'off';

/** Headline counts for one attendance day, graded against each employee's schedule. */
export interface BoardSummary {
  date: string;
  /** Instant the board was computed (ISO). */
  asOf: string;
  isToday: boolean;
  scheduled: number;
  present: number;
  late: number;
  absent: number;
  upcoming: number;
  off: number;
  total: number;
  availableNow: number;
}

export type BoardSummaryResponse = ApiResponse<BoardSummary>;

/** One employee's row on the board for the viewed day. */
export interface BoardRosterEntry {
  employeeId: string;
  name: string | null;
  email: string;
  employeeCode: string | null;
  department: string | null;
  status: AttendanceDayStatus;
  firstIn: string | null;
  /** Clocked in right now (open session today). */
  available: boolean;
}

export interface BoardRosterParams {
  page: number;
  limit: number;
  date?: string;
  search?: string;
  status?: BoardStatusFilter;
}

export type BoardRosterResponse = PaginatedApiResponse<BoardRosterEntry>;

/** Scoreboard window. */
export type TardinessPeriod = 'daily' | 'weekly' | 'monthly';

/** One employee's lateness aggregate over the scoreboard window. */
export interface TardinessEntry {
  rank: number;
  employeeId: string;
  name: string | null;
  email: string;
  employeeCode: string | null;
  department: string | null;
  lateDays: number;
  totalLateMinutes: number;
  avgLateMinutes: number;
  workedDays: number;
}

export interface TardinessParams {
  page: number;
  limit: number;
  period: TardinessPeriod;
  date?: string;
  search?: string;
}

export interface TardinessMeta extends PaginationMeta {
  period: TardinessPeriod;
  from: string;
  to: string;
}

export interface TardinessResponse extends ApiResponse<TardinessEntry[]> {
  meta: TardinessMeta;
}

/* ─── Deployments at clock-in ───────────────────────────── */

export type ActiveDeploymentsResponse = ApiResponse<WorkingFor[]>;

/* ─── Corrections ───────────────────────────────────────── */

export type AttendanceCorrectionKind = 'ADD_PUNCH' | 'VOID_PUNCH' | 'CHANGE_ACCOUNT';
export type AttendanceCorrectionStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export interface CorrectionPerson {
  id: string;
  name: string | null;
  email: string;
}

export interface AttendanceCorrection {
  id: string;
  kind: AttendanceCorrectionKind;
  status: AttendanceCorrectionStatus;
  eventType: ManualEventType | null;
  timestamp: string | null;
  targetEvent: { id: string; eventType: AttendanceEventType; timestamp: string; origin: AttendanceOrigin } | null;
  /** `YYYY-MM-DD` of the day a CHANGE_ACCOUNT applies to. */
  attendanceDate: string | null;
  setsWorkingFor: boolean;
  workingFor: WorkingFor | null;
  reason: string;
  employee: CorrectionPerson & { employeeCode: string | null };
  requestedBy: CorrectionPerson | null;
  decidedBy: CorrectionPerson | null;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
  /** One plain sentence, e.g. "Add Field in at Dec 10, 2026, 8:00 AM". */
  summary: string;
}

export interface AttendanceCorrectionParams {
  page: number;
  limit: number;
  status?: AttendanceCorrectionStatus;
  employeeId?: string;
}

/** What an employee may ask for. `deploymentId` undefined leaves "Working for" alone. */
export interface RequestCorrectionPayload {
  kind: 'ADD_PUNCH' | 'CHANGE_ACCOUNT';
  eventType?: ManualEventType;
  timestamp?: string;
  attendanceDate?: string;
  deploymentId?: string | null;
  reason: string;
}

/** A direct owner/admin correction, applied at once. */
export interface AdminCorrectionPayload {
  employeeId: string;
  kind: AttendanceCorrectionKind;
  eventType?: ManualEventType;
  timestamp?: string;
  attendanceDate?: string;
  deploymentId?: string | null;
  targetEventId?: string;
  reason: string;
}

export const CORRECTION_REASON_MAX_LENGTH = 500;

export type AttendanceCorrectionResponse = ApiResponse<AttendanceCorrection>;
export type AttendanceCorrectionsResponse = PaginatedApiResponse<AttendanceCorrection>;
