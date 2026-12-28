export type AuditModule =
  | 'ATTENDANCE'
  | 'TIMESHEET'
  | 'DEPLOYMENTS'
  | 'TICKETS'
  | 'USERS_AND_ROLES'
  | 'SETTINGS'
  | 'CLIENTS_AND_PROJECTS';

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
  | 'DEPLOYED_EMPLOYEE_REMOVED'
  | 'TICKET_CREATED'
  | 'TICKET_EDITED'
  | 'TICKET_ARCHIVED'
  | 'TICKET_DELETED'
  | 'STATUS_CHANGED'
  | 'PRIORITY_CHANGED'
  | 'ASSIGNEES_CHANGED'
  | 'INVITE_SENT'
  | 'INVITE_ACCEPTED'
  | 'INVITE_REVOKED'
  | 'ROLE_CHANGED'
  | 'USER_DEACTIVATED'
  | 'USER_REACTIVATED'
  | 'ORGANIZATION_UPDATED'
  | 'TICKET_STATUS_CHANGED'
  | 'TICKET_CATEGORY_CHANGED'
  | 'DEPARTMENT_CHANGED'
  | 'SLA_POLICY_CHANGED'
  | 'WEBHOOK_CHANGED'
  | 'INTEGRATION_KEY_CHANGED'
  | 'CLIENT_FIELD_CHANGED'
  | 'PROJECT_FIELD_CHANGED'
  | 'CLIENT_ARCHIVED'
  | 'CLIENT_RESTORED'
  | 'PROJECT_ARCHIVED'
  | 'PROJECT_RESTORED'
  | 'APPTIVO_SYNC';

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
  action?: string | null;
  teamId?: string | null;
  employeeId?: string | null;
  from?: string | null;
  to?: string | null;
}

export interface AuditLogExportFilters {
  module?: string | null;
  action?: string | null;
  teamId?: string | null;
  employeeId?: string | null;
  from?: string | null;
  to?: string | null;
}

export const MODULE_LABELS: Record<AuditModule, string> = {
  ATTENDANCE: 'Attendance',
  TIMESHEET: 'Timesheet',
  DEPLOYMENTS: 'Deployments',
  TICKETS: 'Tickets',
  USERS_AND_ROLES: 'Users & Roles',
  SETTINGS: 'Settings',
  CLIENTS_AND_PROJECTS: 'Clients & Projects',
};

export const MODULE_OPTIONS: { label: string; value: AuditModule }[] = [
  { label: 'Attendance', value: 'ATTENDANCE' },
  { label: 'Timesheet', value: 'TIMESHEET' },
  { label: 'Deployments', value: 'DEPLOYMENTS' },
  { label: 'Tickets', value: 'TICKETS' },
  { label: 'Users & Roles', value: 'USERS_AND_ROLES' },
  { label: 'Settings', value: 'SETTINGS' },
  { label: 'Clients & Projects', value: 'CLIENTS_AND_PROJECTS' },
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
  TICKET_CREATED: 'Ticket created',
  TICKET_EDITED: 'Ticket edited',
  TICKET_ARCHIVED: 'Ticket archived',
  TICKET_DELETED: 'Ticket deleted',
  STATUS_CHANGED: 'Status changed',
  PRIORITY_CHANGED: 'Priority changed',
  ASSIGNEES_CHANGED: 'Assignees changed',
  INVITE_SENT: 'Invite sent',
  INVITE_ACCEPTED: 'Invite accepted',
  INVITE_REVOKED: 'Invite revoked',
  ROLE_CHANGED: 'Role changed',
  USER_DEACTIVATED: 'User deactivated',
  USER_REACTIVATED: 'User reactivated',
  ORGANIZATION_UPDATED: 'Organization updated',
  TICKET_STATUS_CHANGED: 'Ticket status changed',
  TICKET_CATEGORY_CHANGED: 'Ticket category changed',
  DEPARTMENT_CHANGED: 'Department changed',
  SLA_POLICY_CHANGED: 'SLA policy changed',
  WEBHOOK_CHANGED: 'Webhook changed',
  INTEGRATION_KEY_CHANGED: 'Integration key changed',
  CLIENT_FIELD_CHANGED: 'Client field changed',
  PROJECT_FIELD_CHANGED: 'Project field changed',
  CLIENT_ARCHIVED: 'Client archived',
  CLIENT_RESTORED: 'Client restored',
  PROJECT_ARCHIVED: 'Project archived',
  PROJECT_RESTORED: 'Project restored',
  APPTIVO_SYNC: 'Apptivo sync',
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
  TICKETS: [
    'TICKET_CREATED', 'TICKET_EDITED', 'TICKET_ARCHIVED', 'TICKET_DELETED',
    'STATUS_CHANGED', 'PRIORITY_CHANGED', 'ASSIGNEES_CHANGED',
  ],
  USERS_AND_ROLES: [
    'INVITE_SENT', 'INVITE_ACCEPTED', 'INVITE_REVOKED',
    'ROLE_CHANGED', 'USER_DEACTIVATED', 'USER_REACTIVATED',
  ],
  SETTINGS: [
    'ORGANIZATION_UPDATED', 'TICKET_STATUS_CHANGED', 'TICKET_CATEGORY_CHANGED',
    'DEPARTMENT_CHANGED', 'SLA_POLICY_CHANGED', 'WEBHOOK_CHANGED', 'INTEGRATION_KEY_CHANGED',
  ],
  CLIENTS_AND_PROJECTS: [
    'CLIENT_FIELD_CHANGED', 'PROJECT_FIELD_CHANGED',
    'CLIENT_ARCHIVED', 'CLIENT_RESTORED', 'PROJECT_ARCHIVED', 'PROJECT_RESTORED', 'APPTIVO_SYNC',
  ],
};

/** Every action once; EXPORTED belongs to more than one module. */
export const ALL_ACTIONS = [...new Set(Object.values(ACTIONS_BY_MODULE).flat())];

const MODULE_SEVERITY: Record<AuditModule, 'info' | 'contrast' | 'secondary' | 'warn' | 'danger' | 'success'> = {
  ATTENDANCE: 'info',
  TIMESHEET: 'contrast',
  DEPLOYMENTS: 'secondary',
  TICKETS: 'warn',
  USERS_AND_ROLES: 'danger',
  SETTINGS: 'success',
  CLIENTS_AND_PROJECTS: 'info',
};

export function moduleSeverity(module: AuditModule): 'info' | 'contrast' | 'secondary' | 'warn' | 'danger' | 'success' {
  return MODULE_SEVERITY[module];
}
