import { DOCUMENT, inject } from '@angular/core';
import { CanActivateFn } from '@angular/router';

import { environment } from '../../../environments/environment.dev';
import { AuthService } from './auth.service';

/**
 * Opens the separate onboarding app when one is configured; otherwise the built-in presentation loads.
 * Every way into onboarding (invitation, auto-launch, banner, profile, settings) uses this one route.
 */
export const onboardingHandoffGuard: CanActivateFn = () => {
  const authService = inject(AuthService);
  // The router runs this alongside authGuard, so leave anyone it will turn away to it.
  if (!environment.onboardingUrl || !authService.isAuthenticated() || !authService.organizationId()) return true;

  inject(DOCUMENT).location.assign(environment.onboardingUrl);
  return false;
};
