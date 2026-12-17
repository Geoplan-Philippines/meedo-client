import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth/auth.guard';
import { onboardingHandoffGuard } from './core/auth/onboarding-handoff.guard';

/** The app chrome (header, sidebar, notifications) loads with the first signed-in page, not at startup. */
const loadMainLayout = () => import('./layout/main-layout/main-layout').then((m) => m.MainLayout);

export const routes: Routes = [
  {
    path: 'notifications', loadComponent: loadMainLayout, canActivate: [authGuard], data: { preload: true },
    loadChildren: () => import('./modules/notifications/notifications.routes').then(m => m.notificationsRoutes),
  },
  { path: '', pathMatch: 'full', redirectTo: 'timekeeping' },
  {
    path: 'auth',
    canActivate: [guestGuard],
    loadChildren: () =>
      import('./modules/auth/auth.routes').then((m) => m.authRoutes),
  },
  {
    path: 'tickets',
    loadComponent: loadMainLayout,
    canActivate: [authGuard],
    data: { preload: true },
    loadChildren: () =>
      import('./modules/tickets/tickets.routes').then((m) => m.ticketsRoutes),
  },
  {
    path: 'clients',
    loadComponent: loadMainLayout,
    canActivate: [authGuard],
    data: { preload: true },
    loadChildren: () =>
      import('./modules/clients/clients.routes').then((m) => m.clientsRoutes),
  },
  {
    path: 'timekeeping',
    loadComponent: loadMainLayout,
    canActivate: [authGuard],
    data: { preload: true },
    loadChildren: () =>
      import('./modules/timekeeping/timekeeping.routes').then((m) => m.timekeepingRoutes)
  },
  {
    path: 'crm',
    loadComponent: loadMainLayout,
    canActivate: [authGuard],
    data: { preload: true },
    loadChildren: () =>
      import('./modules/crm/crm.routes').then((m) => m.crmRoutes),
  },
  {
    path: 'company/onboarding',
    canActivate: [authGuard, onboardingHandoffGuard],
    loadComponent: () =>
      import('./modules/company/onboarding-presentation/onboarding-presentation').then(
        (m) => m.OnboardingPresentation,
      ),
  },
  {
    path: 'company',
    loadComponent: loadMainLayout,
    canActivate: [authGuard],
    data: { preload: true },
    loadChildren: () =>
      import('./modules/company/company.routes').then((m) => m.companyRoutes),
  },
  {
    path: 'settings',
    loadComponent: loadMainLayout,
    canActivate: [authGuard],
    data: { preload: true },
    loadChildren: () =>
      import('./modules/settings/settings.routes').then((m) => m.settingsRoutes),
  },

  {
    path: 'invite/:id',
    loadComponent: () =>
      import('./modules/auth/accept-invitation/accept-invitation').then((m) => m.AcceptInvitation),
  },
  {
    path: 'no-access',
    loadComponent: () =>
      import('./modules/auth/no-access/no-access').then((m) => m.NoAccess),
  },
  {
    path: 'unsubscribe/:token',
    loadComponent: () =>
      import('./modules/public/unsubscribe/unsubscribe').then((m) => m.UnsubscribePage),
  },
  {
    path: 'support/:token',
    loadComponent: () =>
      import('./modules/public/support-intake/support-intake').then((m) => m.SupportIntakePage),
  },
  {
    path: 'track/:token',
    loadComponent: () =>
      import('./modules/public/ticket-tracker/ticket-tracker').then((m) => m.TicketTrackerPage),
  },
  {
    path: 'privacy',
    loadComponent: () =>
      import('./modules/public/privacy/privacy').then((m) => m.PrivacyPage),
  },
  {
    path: 'terms',
    loadComponent: () =>
      import('./modules/public/terms/terms').then((m) => m.TermsPage),
  },
  {
    path: '404',
    loadComponent: () =>
      import('./modules/not-found/not-found').then((m) => m.NotFound),
  },
  {
    path: '**',
    redirectTo: '404',
  },
];
