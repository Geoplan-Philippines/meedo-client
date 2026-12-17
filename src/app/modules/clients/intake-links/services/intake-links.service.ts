import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { environment } from '../../../../../environments/environment.dev';
import { ApiResponse } from '../../../../shared/interface/api-response.interface';
import { CreateIntakeLinkPayload, IntakeLink, UpdateIntakeLinkPayload } from '../models/intake-link.model';

/** A client's public intake links. Owners and admins only. */
@Injectable({ providedIn: 'root' })
export class IntakeLinksService {
  private readonly http = inject(HttpClient);

  /** Newest first; a project id keeps only the links locked to that project. */
  list(clientId: string, projectId: string | null = null): Observable<IntakeLink[]> {
    return this.http
      .get<ApiResponse<IntakeLink[]>>(this.url(clientId), {
        params: projectId ? { projectId } : {},
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  create(clientId: string, payload: CreateIntakeLinkPayload): Observable<IntakeLink> {
    return this.http
      .post<ApiResponse<IntakeLink>>(this.url(clientId), payload, { withCredentials: true })
      .pipe(map((res) => res.data));
  }

  update(clientId: string, linkId: string, payload: UpdateIntakeLinkPayload): Observable<IntakeLink> {
    return this.http
      .patch<ApiResponse<IntakeLink>>(`${this.url(clientId)}/${linkId}`, payload, { withCredentials: true })
      .pipe(map((res) => res.data));
  }

  /** Gives the link a new URL; the previous one stops working at once. */
  rotate(clientId: string, linkId: string): Observable<IntakeLink> {
    return this.http
      .post<ApiResponse<IntakeLink>>(`${this.url(clientId)}/${linkId}/rotate`, {}, { withCredentials: true })
      .pipe(map((res) => res.data));
  }

  delete(clientId: string, linkId: string): Observable<void> {
    return this.http.delete<void>(`${this.url(clientId)}/${linkId}`, { withCredentials: true });
  }

  private url(clientId: string): string {
    return `${environment.apiBaseUrl}/clients/${clientId}/intake-links`;
  }
}
