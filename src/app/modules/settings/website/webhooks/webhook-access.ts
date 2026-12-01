import { Observable, of, switchMap } from 'rxjs';

import { AuthService } from '../../../../core/auth/auth.service';
import { isOrganizationAdmin } from '../../../../core/auth/org-admin.guard';

/**
 * Runs a webhooks request only for an owner or admin and emits `null` for anyone
 * else; every webhooks route rejects other roles. It asks the server for the role
 * because `AuthService.isAdmin` is still false while the role loads after a reload.
 */
export function loadAsWebhookManager<T>(auth: AuthService, request: () => Observable<T>): Observable<T | null> {
  return auth
    .getActiveMemberRole(auth.organizationId() ?? undefined)
    .pipe(switchMap((role) => (isOrganizationAdmin(role) ? request() : of(null))));
}
