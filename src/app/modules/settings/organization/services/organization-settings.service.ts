import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { environment } from '../../../../../environments/environment.dev';
import { ApiResponse } from '../../../../shared/interface/api-response.interface';
import { OrganizationInfo, UpdateOrganizationPayload } from '../models/organization.model';

@Injectable({ providedIn: 'root' })
export class OrganizationSettingsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/settings/organization`;

  getOrganization(): Observable<OrganizationInfo> {
    return this.http
      .get<ApiResponse<OrganizationInfo>>(this.baseUrl, { withCredentials: true })
      .pipe(map((res) => res.data));
  }

  updateOrganization(payload: UpdateOrganizationPayload): Observable<OrganizationInfo> {
    return this.http
      .patch<ApiResponse<OrganizationInfo>>(this.baseUrl, payload, { withCredentials: true })
      .pipe(map((res) => res.data));
  }

  uploadLogo(file: File): Observable<{ url: string }> {
    const form = new FormData();
    form.append('file', file);
    return this.http
      .post<ApiResponse<{ url: string }>>(`${this.baseUrl}/logo`, form, { withCredentials: true })
      .pipe(map((res) => res.data));
  }
}
