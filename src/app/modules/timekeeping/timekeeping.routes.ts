import { Routes } from '@angular/router';

import { orgAdminGuard } from '../../core/auth/org-admin.guard';

export const timekeepingRoutes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'attendance',
  },
  {
    path: 'dashboard',
    data: { preload: true },
    loadComponent: () =>
      import('./attendance/dashboard/dashboard').then((m) => m.AttendanceDashboard),
  },
  {
    path: 'attendance',
    data: { preload: true },
    loadComponent: () =>
      import('./attendance/timesheet/timesheet').then((m) => m.Timesheet),
  },
  {
    path: 'attendance/recognition',
    loadComponent: () =>
      import('./attendance/attendance').then((m) => m.Attendance),
  },
  {
    path: 'attendance/corrections',
    loadComponent: () =>
      import('./attendance/corrections/corrections').then((m) => m.Corrections),
  },
  {
    path: 'attendance/:employeeId',
    loadComponent: () =>
      import('./attendance/employee-detail/employee-detail').then((m) => m.EmployeeDetail),
  },
  {
    path: 'timesheet',
    data: { preload: true },
    loadComponent: () =>
      import('./timesheet/timesheet').then((m) => m.Timesheet),
    canDeactivate: [
      (component: { confirmDiscardChanges: () => boolean }) =>
        component.confirmDiscardChanges(),
    ],
  },
  {
    path: 'timesheet/approval/review',
    loadComponent: () =>
      import('./timesheet/review/timesheet-review').then((m) => m.TimesheetReview),
  },
  {
    path: 'deployment-report',
    canActivate: [orgAdminGuard],
    loadComponent: () =>
      import('./deployment-report/deployment-report').then((m) => m.DeploymentReport),
  },
  {
    path: 'timesheet/approval',
    data: { preload: true },
    loadComponent: () =>
      import('./timesheet/approval/timesheet-approval').then((m) => m.TimesheetApproval),
  },
];
