export type AuditModule = 'ATTENDANCE' | 'TIMESHEET' | 'DEPLOYMENTS';

export type AuditAction =
  | 'CLOCK_IN'
  | 'CLOCK_OUT'
  | 'AUTO_CLOCK_OUT'
  | 'ATTENDANCE_CORRECTION'
  | 'CORRECTION_REQUESTED'
  | 'CORRECTION_REJECTED'
  | 'SHIFT_CHANGED'
  | 'SCHEDULE_CHANGED'
  | 'HOLIDAY_CHANGED'
  | 'SCHEDULE_ASSIGNMENT_CHANGED'
  | 'ATTENDANCE_POLICY_CHANGED'
  | 'BIOMETRIC_SYNC'
  | 'ENTRY_CREATED'
  | 'ENTRY_UPDATED'
  | 'ENTRY_DELETED'
  | 'SUBMITTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'WEEK_LOCKED'
  | 'WEEK_UNLOCKED'
  | 'EXPORTED'
  | 'DEPLOYMENT_CREATED'
  | 'DEPLOYMENT_UPDATED'
  | 'DEPLOYMENT_ARCHIVED'
  | 'DEPLOYMENT_RESTORED'
  | 'DEPLOYED_EMPLOYEE_ADDED'
  | 'DEPLOYED_EMPLOYEE_CHANGED'
  | 'DEPLOYED_EMPLOYEE_REMOVED';

export interface AuditLogActor {
  id: string;
  user: {
    id: string;
    name: string | null;
    email: string;
    image: string | null;
  };
}

export interface AuditLogEmployee {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
}

export interface AuditLogDepartment {
  id: string;
  name: string;
}

export type AuditLogChanges = Record<string, { from: unknown; to: unknown }>;

export interface AuditLogEntry {
  id: string;
  organizationId: string;
  module: AuditModule;
  action: AuditAction;
  description: string;
  actorMemberId: string | null;
  actor: AuditLogActor | null;
  employeeId: string | null;
  employee: AuditLogEmployee | null;
  entityType: string | null;
  entityId: string | null;
  changes: AuditLogChanges | null;
  createdAt: string;
  departments: AuditLogDepartment[];
}

export interface AuditLogListQuery {
  page: number;
  limit: number;
  module?: string | null;
  teamId: string;
  employeeId?: string | null;
  from?: string | null;
  to?: string | null;
}

export interface AuditLogExportFilters {
  module?: string | null;
  teamId?: string | null;
  employeeId?: string | null;
  from?: string | null;
  to?: string | null;
}

export const MODULE_LABELS: Record<AuditModule, string> = {
  ATTENDANCE: 'Attendance',
  TIMESHEET: 'Timesheet',
  DEPLOYMENTS: 'Deployments',
};

export const MODULE_OPTIONS: { label: string; value: AuditModule }[] = [
  { label: 'Attendance', value: 'ATTENDANCE' },
  { label: 'Timesheet', value: 'TIMESHEET' },
  { label: 'Deployments', value: 'DEPLOYMENTS' },
];

export const ACTION_LABELS: Record<AuditAction, string> = {
  CLOCK_IN: 'Clocked in',
  CLOCK_OUT: 'Clocked out',
  AUTO_CLOCK_OUT: 'Auto clocked out',
  ATTENDANCE_CORRECTION: 'Attendance correction',
  CORRECTION_REQUESTED: 'Correction requested',
  CORRECTION_REJECTED: 'Correction rejected',
  SHIFT_CHANGED: 'Shift changed',
  SCHEDULE_CHANGED: 'Schedule changed',
  HOLIDAY_CHANGED: 'Holiday changed',
  SCHEDULE_ASSIGNMENT_CHANGED: 'Schedule assignment changed',
  ATTENDANCE_POLICY_CHANGED: 'Attendance policy changed',
  BIOMETRIC_SYNC: 'Biometric sync',
  ENTRY_CREATED: 'Entry created',
  ENTRY_UPDATED: 'Entry updated',
  ENTRY_DELETED: 'Entry deleted',
  SUBMITTED: 'Submitted',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  WEEK_LOCKED: 'Week locked',
  WEEK_UNLOCKED: 'Week unlocked',
  EXPORTED: 'Exported',
  DEPLOYMENT_CREATED: 'Deployment created',
  DEPLOYMENT_UPDATED: 'Deployment updated',
  DEPLOYMENT_ARCHIVED: 'Deployment archived',
  DEPLOYMENT_RESTORED: 'Deployment restored',
  DEPLOYED_EMPLOYEE_ADDED: 'Person deployed',
  DEPLOYED_EMPLOYEE_CHANGED: 'Deployment dates changed',
  DEPLOYED_EMPLOYEE_REMOVED: 'Removed from deployment',
};

export const ACTIONS_BY_MODULE: Record<AuditModule, AuditAction[]> = {
  ATTENDANCE: [
    'CLOCK_IN', 'CLOCK_OUT', 'AUTO_CLOCK_OUT', 'ATTENDANCE_CORRECTION', 'CORRECTION_REQUESTED', 'CORRECTION_REJECTED',
    'SHIFT_CHANGED', 'SCHEDULE_CHANGED', 'HOLIDAY_CHANGED',
    'SCHEDULE_ASSIGNMENT_CHANGED', 'ATTENDANCE_POLICY_CHANGED', 'BIOMETRIC_SYNC',
  ],
  TIMESHEET: [
    'ENTRY_CREATED', 'ENTRY_UPDATED', 'ENTRY_DELETED',
    'SUBMITTED', 'APPROVED', 'REJECTED',
    'WEEK_LOCKED', 'WEEK_UNLOCKED', 'EXPORTED',
  ],
  DEPLOYMENTS: [
    'DEPLOYMENT_CREATED', 'DEPLOYMENT_UPDATED', 'DEPLOYMENT_ARCHIVED', 'DEPLOYMENT_RESTORED',
    'DEPLOYED_EMPLOYEE_ADDED', 'DEPLOYED_EMPLOYEE_CHANGED', 'DEPLOYED_EMPLOYEE_REMOVED', 'EXPORTED',
  ],
};

/** Every action once; EXPORTED belongs to more than one module. */
export const ALL_ACTIONS = [...new Set(Object.values(ACTIONS_BY_MODULE).flat())];

const MODULE_SEVERITY: Record<AuditModule, 'info' | 'contrast' | 'secondary'> = {
  ATTENDANCE: 'info',
  TIMESHEET: 'contrast',
  DEPLOYMENTS: 'secondary',
};

export function moduleSeverity(module: AuditModule): 'info' | 'contrast' | 'secondary' {
  return MODULE_SEVERITY[module];
}
