import { Routes } from '@angular/router';

import { orgAdminGuard } from '../../core/auth/org-admin.guard';

/**
 * Client pages reuse Customers, Projects and Tickets:
 *   /clients                                        -> All Clients (Customers)
 *   /clients/:clientId                              -> Projects for one client
 *   /clients/:clientId/deployments                  -> Deployments for one client (owners and admins)
 *   /clients/:clientId/intake-links                 -> Public intake links for one client (owners and admins)
 *   /clients/:clientId/projects/:projectId           -> Project detail in the Projects screen
 *   /clients/:clientId/projects/:projectId/tickets  -> Tickets (list/board) for one project
 */
export const clientsRoutes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    data: { preload: true },
    loadComponent: () => import('../settings/customers/customers').then((m) => m.Customers),
  },
  {
    path: ':clientId/projects',
    pathMatch: 'full',
    redirectTo: ':clientId',
  },
  {
    path: ':clientId',
    pathMatch: 'full',
    data: { preload: true },
    loadComponent: () => import('../settings/projects/projects').then((m) => m.Projects),
  },
  {
    path: ':clientId/deployments',
    canActivate: [orgAdminGuard],
    loadComponent: () => import('./deployments/deployments').then((m) => m.ClientDeployments),
  },
  {
    path: ':clientId/intake-links',
    canActivate: [orgAdminGuard],
    loadComponent: () => import('./intake-links/client-intake-links').then((m) => m.ClientIntakeLinks),
  },
  {
    path: ':clientId/projects/:projectId',
    pathMatch: 'full',
    loadComponent: () => import('../settings/projects/projects').then((m) => m.Projects),
  },
  {
    path: ':clientId/projects/:projectId/tickets',
    data: { preload: true },
    loadComponent: () => import('../tickets/tickets').then((m) => m.Tickets),
  },
];
