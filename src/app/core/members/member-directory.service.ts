import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of } from 'rxjs';

import { environment } from '../../../environments/environment.dev';
import { cacheContext } from '../http/api-cache';
import { PaginatedApiResponse } from '../../shared/interface/paginated-response.interface';
import { PageQuery, toHttpParams } from '../../shared/data/page-query';

export interface OrgMember {
  id: string;
  userId: string;
  organizationId: string;
  role: string;
  createdAt: string;
  displayName: string;
  jobTitle?: string | null;
  onboardingRequired?: boolean;
  onboardingCompletedAt?: string | null;
  onboardingDismissedAt?: string | null;
  user: {
    id: string;
    name: string | null;
    email: string;
    image: string | null;
  };
  /** Teams this member belongs to, alphabetically sorted. Present when fetched from the member listing. */
  teams?: { id: string; name: string; isLead?: boolean }[];
  /** Client deployments the person is on today. Present when fetched from the member listing. */
  deployments?: MemberDeployment[];
}

/** A client deployment a member is on today. `endDate` is `YYYY-MM-DD`, inclusive. */
export interface MemberDeployment {
  deploymentId: string;
  deploymentName: string;
  clientId: string;
  clientName: string;
  endDate: string;
}

/** Member list `deployment` filter: on no deployment today, on any, or a client id. */
export const MEMBER_DEPLOYMENT_FILTERS = { internal: 'internal', deployed: 'deployed' } as const;

export type MemberSortField = 'name' | 'email' | 'role' | 'createdAt';

export interface MemberListQuery extends PageQuery {
  /** Only members assigned to this team. */
  teamId?: string | null;
  role?: 'member' | 'admin' | 'owner' | null;
  /** `internal`, `deployed`, or a client id (deployed to that client today). */
  deployment?: string | null;
}

/** The signed-in user's membership in the active organization. */
export interface ActiveMember {
  id: string;
  userId: string;
  organizationId: string;
  role: string;
}

/** Raw shape returned by the server (user has teamMembers before we transform it). */
interface RawMember {
  id: string;
  userId: string;
  organizationId: string;
  role: string;
  createdAt: string;
  jobTitle?: string | null;
  onboardingRequired?: boolean;
  onboardingCompletedAt?: string | null;
  onboardingDismissedAt?: string | null;
  deployments?: MemberDeployment[];
  user: {
    id: string;
    name: string | null;
    email: string;
    image: string | null;
    teamMembers?: { isLead?: boolean; team: { id: string; name: string } }[];
  };
}

@Injectable({ providedIn: 'root' })
export class MemberDirectoryService {
  private readonly http = inject(HttpClient);
  private readonly membersUrl = `${environment.apiBaseUrl}/settings/members`;
  private readonly organizationUrl = `${environment.apiBaseUrl}/auth/organization`;

  list(query: MemberListQuery): Observable<PaginatedApiResponse<OrgMember>> {
    return this.http
      .get<PaginatedApiResponse<RawMember>>(this.membersUrl, {
        params: toHttpParams(query),
        context: cacheContext('members'),
        withCredentials: true,
      })
      .pipe(map((response) => ({ ...response, data: response.data.map(toOrgMember) })));
  }

  /** The caller's own member row (its id is what tickets store as an assignee). */
  activeMember(): Observable<ActiveMember | null> {
    return this.http
      .get<ActiveMember | null>(`${this.organizationUrl}/get-active-member`, {
        context: cacheContext('members'),
        withCredentials: true,
      })
      .pipe(catchError(() => of(null)));
  }
}

function toOrgMember(raw: RawMember): OrgMember {
  const { teamMembers, ...restUser } = raw.user;
  return {
    ...raw,
    user: restUser,
    teams: (teamMembers ?? []).map((tm) => ({
      ...tm.team,
      ...(tm.isLead !== undefined ? { isLead: tm.isLead } : {}),
    })),
    displayName: raw.user?.name || raw.user?.email || raw.id,
  };
}

export function withDisplayName(member: Omit<OrgMember, 'displayName'>): OrgMember {
  return { ...member, displayName: member.user?.name || member.user?.email || member.id };
}
