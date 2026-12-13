/** How a listed day reads against the timesheet. Only Verified days count hours. */
export type DeploymentDayMark =
  | 'VERIFIED'
  | 'TIMESHEET_NOT_APPROVED'
  | 'NO_TIMESHEET'
  | 'MISSING_TIME_OUT'
  | 'IN_PROGRESS'
  | 'NO_ATTENDANCE';

export const DEPLOYMENT_DAY_MARK_LABELS: Record<DeploymentDayMark, string> = {
  VERIFIED: 'Verified',
  TIMESHEET_NOT_APPROVED: 'Timesheet not approved',
  NO_TIMESHEET: 'No timesheet',
  MISSING_TIME_OUT: 'Missing time-out',
  IN_PROGRESS: 'In progress',
  NO_ATTENDANCE: 'No attendance',
};

export const DEPLOYMENT_DAY_MARK_TONE: Record<DeploymentDayMark, string> = {
  VERIFIED: 'bg-muted-success text-muted-success-foreground',
  TIMESHEET_NOT_APPROVED: 'bg-muted-warning text-muted-warning-foreground',
  NO_TIMESHEET: 'bg-muted-warning text-muted-warning-foreground',
  MISSING_TIME_OUT: 'bg-muted-destructive text-muted-destructive-foreground',
  IN_PROGRESS: 'bg-muted-info text-muted-info-foreground',
  NO_ATTENDANCE: 'bg-muted-destructive text-muted-destructive-foreground',
};

/** Counted hours, split as in the payroll export. */
export interface ReportHours {
  regular: number;
  overtime: number;
  nightDifferential: number;
  restDay: number;
  total: number;
}

export interface ReportPunchTime {
  at: string;
  /** Office, Field, WFH or Door tap. */
  mode: string;
}

export interface DeploymentReportDay {
  /** `YYYY-MM-DD`, Asia/Manila. */
  date: string;
  weekday: string;
  deploymentName: string | null;
  mark: DeploymentDayMark;
  timeIn: ReportPunchTime | null;
  timeOut: ReportPunchTime | null;
  /** Last out minus first in. Shown for comparison, never counted. */
  clockedHours: number | null;
  /** Hours on the day's timesheet entries, any status, leave and offset excluded. */
  timesheetHours: number;
  counted: ReportHours;
  /** "Project · work order" of the day's entries. */
  projects: string[];
}

export interface DeploymentReportSummary {
  verifiedDays: number;
  /** Listed days marked anything but Verified. */
  reviewDays: number;
  hours: ReportHours;
}

export interface DeploymentReportPerson {
  employee: { id: string; name: string; email: string; employeeCode: string | null };
  summary: DeploymentReportSummary;
  days: DeploymentReportDay[];
}

export interface DeploymentReport {
  client: { id: string; name: string };
  deployments: { id: string; name: string; startDate: string; endDate: string; isArchived: boolean }[];
  from: string;
  to: string;
  people: DeploymentReportPerson[];
  totals: DeploymentReportSummary;
}

export interface DeploymentReportQuery {
  clientId: string;
  deploymentId?: string | null;
  employeeId?: string | null;
  from: string;
  to: string;
}

export type DeploymentReportFormat = 'pdf' | 'xlsx';

/** Longest range one report may cover, in days; the API enforces the same. */
export const MAX_REPORT_DAYS = 92;
