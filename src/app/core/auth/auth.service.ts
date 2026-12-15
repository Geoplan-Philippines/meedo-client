import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { map, Observable, take, catchError, of } from 'rxjs';
import { ApiResponse } from '../../shared/interface/api-response.interface';
import { createAuthClient } from 'better-auth/client';
import { environment } from '../../../environments/environment.dev';
import { AuthUser } from './auth.types';
import { isOrganizationAdmin } from './org-admin.guard';
import { clearUserDrafts } from '../drafts/draft-storage';

export interface PendingInvitation {
  id: string;
  organizationName: string;
  role: string;
  expiresAt: string;
}

export interface InvitationPreview {
  email: string;
  role: string;
  expiresAt: string;
  inviterName: string;
  organizationName: string;
}

/**
 * What a fresh session check found. `unknown` means the check itself failed
 * (network or server error), so it proves nothing either way.
 */
export type SessionStatus = 'active' | 'gone' | 'unknown';

const HTTP_UNAUTHORIZED = 401;

type SessionData = {
  session: {
    activeOrganizationId: string | null;
    activeTeamId: string | null;
  };
  user: AuthUser;
} | null;

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly client = createAuthClient({
    baseURL: environment.apiBaseUrl.startsWith('http')
      ? `${environment.apiBaseUrl}/auth`
      : `${window.location.origin}${environment.apiBaseUrl}/auth`,
  });

  private readonly _session = signal<SessionData>(null);
  private readonly _memberRole = signal<string | null>(null);

  readonly currentUser = computed(() => this._session()?.user ?? null);
  readonly isAuthenticated = computed(() => this._session() !== null);

  readonly organizationId = computed(() =>
    this._session()?.session?.activeOrganizationId ?? null
  );

  readonly memberRole = this._memberRole.asReadonly();
  readonly isAdmin = computed(() => isOrganizationAdmin(this._memberRole()));

  getActiveMemberRole(organizationId?: string): Observable<string> {
    return this.http
      .get<{ role: string }>(
        `${environment.apiBaseUrl}/auth/organization/get-active-member-role`,
        {
          params: organizationId ? { organizationId } : {},
          withCredentials: true,
        },
      )
      .pipe(map((response) => response.role));
  }

  private loadMemberRole(): void {
    const organizationId = this.organizationId();
    if (!organizationId) return;

    this.getActiveMemberRole(organizationId)
      .pipe(
        take(1),
        catchError(() => of(null)),
      )
      .subscribe((role) => this._memberRole.set(role));
  }

  async initialize(): Promise<void> {
    try {
      await this.loadSession();
    } catch (err) {
      console.error('[AuthService] Failed to load session:', err);
    }
  }

  private async loadSession(): Promise<void> {
    const { data } = await this.client.getSession();
    this._session.set(data as SessionData);
    this.loadMemberRole();
  }

  async login(payload: { email: string; password: string }) {
    const { data, error } = await this.client.signIn.email({
      email: payload.email,
      password: payload.password,
    });

    if (data) {
      await this.loadSession();
    }

    return { data, error };
  }

  async loginWithGoogle(callbackURL?: string) {
    const resolved = callbackURL?.startsWith('/')
      ? `${window.location.origin}${callbackURL}`
      : (callbackURL ?? window.location.origin);
    return this.client.signIn.social({
      provider: 'google',
      callbackURL: resolved,
      errorCallbackURL: `${window.location.origin}/auth/login`,
    });
  }

  async acceptInvitation(invitationId: string): Promise<void> {
    await this.http
      .post(
        `${environment.apiBaseUrl}/auth/organization/accept-invitation`,
        { invitationId },
        { withCredentials: true },
      )
      .toPromise();
    await this.loadSession();
  }

  async setActiveOrganization(organizationId: string): Promise<void> {
    await this.http
      .post(
        `${environment.apiBaseUrl}/auth/organization/set-active`,
        { organizationId },
        { withCredentials: true },
      )
      .toPromise();
    await this.loadSession();
  }

  setPassword(newPassword: string): Observable<{ message: string }> {
    return this.http.patch<{ message: string }>(
      `${environment.apiBaseUrl}/admin/account/password`,
      { newPassword },
      { withCredentials: true },
    );
  }

  getMyInvitations(): Observable<PendingInvitation[]> {
    return this.http
      .get<ApiResponse<PendingInvitation[]>>(
        `${environment.apiBaseUrl}/admin/invitations/mine`,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data));
  }

  getInvitationPreview(invitationId: string): Observable<InvitationPreview> {
    return this.http
      .get<ApiResponse<InvitationPreview>>(
        `${environment.apiBaseUrl}/admin/invitations/${invitationId}/preview`,
      )
      .pipe(map((res) => res.data));
  }

  /**
   * Asks the server whether this browser still has a session. It only reads:
   * the session is not refreshed and local state is not changed.
   */
  async checkSession(): Promise<SessionStatus> {
    try {
      const { data, error } = await this.client.getSession({
        query: { disableRefresh: true, disableCookieCache: true },
      });
      if (error) return error.status === HTTP_UNAUTHORIZED ? 'gone' : 'unknown';
      return data?.session ? 'active' : 'gone';
    } catch {
      return 'unknown';
    }
  }

  /** Updates the in-memory session user's display name or avatar URL immediately. */
  patchCurrentUser(patch: { name?: string; image?: string | null }): void {
    this._session.update((current) =>
      current ? { ...current, user: { ...current.user, ...patch } } : current,
    );
  }

  /** Updates the in-memory session user's avatar URL immediately after a photo change. */
  updateCurrentUserImage(image: string | null): void {
    this.patchCurrentUser({ image });
  }

  /** Forgets the session in this tab only. The server session is left alone. */
  clearLocalSession(): void {
    this._session.set(null);
    this._memberRole.set(null);
  }

  /** The user's own sign-out: ends the session on the server, then here. */
  async logout(): Promise<void> {
    const userId = this.currentUser()?.id;
    try {
      await this.client.signOut();
    } finally {
      // Unsent drafts stay on a shared computer only until their owner signs out.
      if (userId) clearUserDrafts(userId);
      this.clearLocalSession();
    }
  }
}
