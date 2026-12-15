import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';

import { AuthService } from './auth.service';

/** Allow only authenticated users; otherwise send to login. Signed-in users with no active organization are redirected to their pending invitation or the no-access page. */
export const authGuard: CanActivateFn = () => {
  const authService = inject(AuthService);
  const router = inject(Router);

  if (!authService.isAuthenticated()) {
    return router.createUrlTree(['/auth/login']);
  }

  if (authService.organizationId()) {
    return true;
  }

  return authService.getMyInvitations().pipe(
    map((invitations) => {
      if (invitations.length > 0) {
        return router.createUrlTree(['/invite', invitations[0].id]);
      }
      return router.createUrlTree(['/no-access']);
    }),
    catchError(() => of(router.createUrlTree(['/no-access']))),
  );
};

/** Keep authenticated users out of the auth pages. */
export const guestGuard: CanActivateFn = () => {
  const authService = inject(AuthService);
  const router = inject(Router);

  return authService.isAuthenticated()
    ? router.createUrlTree(['/timekeeping/attendance'])
    : true;
};
