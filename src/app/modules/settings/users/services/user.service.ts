import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable, timeout } from 'rxjs';

import { environment } from '../../../../../environments/environment.dev';
import { ApiResponse } from '../../../../shared/interface/api-response.interface';
import {
  HikvisionDirectorySnapshot,
  HikvisionDirectoryUser,
  Invitation,
  InviteMemberPayload,
  InviteMemberResponse,
  MemberDetails,
  OnboardMemberPayload,
  OnboardMemberResponse,
  UpdateMemberPayload,
} from '../models/users.model';
import { ListStateConfig } from '../../../../shared/data/url-list-state';

/** Users list: newest members first, sortable by name, email, role and join date. */
export const USERS_LIST: ListStateConfig = {
  pageSize: 25,
  sortField: 'createdAt',
  sortOrder: 'desc',
  sortFields: ['name', 'email', 'role', 'createdAt'],
  /** `deployment`: '' for everyone, else a member list deployment filter. */
  filters: { deployment: '' },
};

/**
 * Timeout for loading the synced Hikvision user directory from `meedo-server`.
 * The list is served from the server's synced cache pushed by the on-premise agent.
 */
export const BIOMETRIC_USERS_TIMEOUT_MS = 10_000;

@Injectable({ providedIn: 'root' })
export class UserService {
  private readonly http = inject(HttpClient);
  private readonly adminUrl = `${environment.apiBaseUrl}/admin`;
  private readonly attendanceUrl = `${environment.apiBaseUrl}/attendance`;

  getHikvisionUsers(): Observable<HikvisionDirectorySnapshot> {
    return this.http
      .get<ApiResponse<{ users: Omit<HikvisionDirectoryUser, 'displayName'>[]; lastSyncedAt?: string | null }>>(
        `${this.attendanceUrl}/biometrics/users`,
        { withCredentials: true },
      )
      .pipe(
        timeout({ first: BIOMETRIC_USERS_TIMEOUT_MS }),
        map((response) => ({
          users: response.data.users.map((user) => ({
            ...user,
            displayName: user.name
              ? `${user.employeeNo} - ${user.name}`
              : user.employeeNo,
          })),
          lastSyncedAt: response.data.lastSyncedAt ?? null,
        })),
      );
  }

  getMember(memberId: string): Observable<MemberDetails> {
    return this.http
      .get<ApiResponse<MemberDetails>>(`${this.adminUrl}/members/${memberId}`, {
        withCredentials: true,
      })
      .pipe(map((response) => response.data));
  }

  onboardMember(payload: OnboardMemberPayload): Observable<OnboardMemberResponse> {
    return this.http
      .post<ApiResponse<OnboardMemberResponse>>(
        `${this.adminUrl}/onboard-member`,
        payload,
        { withCredentials: true },
      )
      .pipe(map((response) => response.data));
  }

  inviteMember(payload: InviteMemberPayload): Observable<InviteMemberResponse> {
    return this.http
      .post<ApiResponse<InviteMemberResponse>>(
        `${this.adminUrl}/invite-member`,
        payload,
        { withCredentials: true },
      )
      .pipe(map((response) => response.data));
  }

  listInvitations(): Observable<Invitation[]> {
    return this.http
      .get<ApiResponse<Invitation[]>>(`${this.adminUrl}/invitations`, { withCredentials: true })
      .pipe(map((response) => response.data));
  }

  cancelInvitation(invitationId: string): Observable<void> {
    return this.http
      .delete<void>(`${this.adminUrl}/invitations/${invitationId}`, { withCredentials: true });
  }

  updateMember(memberId: string, payload: UpdateMemberPayload): Observable<MemberDetails> {
    return this.http
      .patch<ApiResponse<MemberDetails>>(
        `${this.adminUrl}/members/${memberId}`,
        payload,
        { withCredentials: true },
      )
      .pipe(map((response) => response.data));
  }

  uploadMemberPhoto(memberId: string, file: File): Observable<{ url: string }> {
    const formData = new FormData();
    formData.append('file', file);
    return this.http
      .post<ApiResponse<{ url: string }>>(
        `${this.adminUrl}/members/${memberId}/photo`,
        formData,
        { withCredentials: true },
      )
      .pipe(map((response) => response.data));
  }

  deactivateMember(memberId: string): Observable<void> {
    return this.http.patch<void>(`${this.adminUrl}/members/${memberId}/deactivate`, {}, { withCredentials: true });
  }
}
