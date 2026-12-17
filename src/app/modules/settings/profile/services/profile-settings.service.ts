import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { environment } from '../../../../../environments/environment.dev';
import { ApiResponse } from '../../../../shared/interface/api-response.interface';
import {
  MyProfile,
  UpdateMyPasswordPayload,
  UpdateMyProfilePayload,
} from '../models/profile.model';

@Injectable({ providedIn: 'root' })
export class ProfileSettingsService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiBaseUrl}/settings/profile`;

  getProfile(): Observable<MyProfile> {
    return this.http
      .get<ApiResponse<MyProfile>>(this.url, { withCredentials: true })
      .pipe(map((res) => res.data));
  }

  updateProfile(payload: UpdateMyProfilePayload): Observable<MyProfile> {
    return this.http
      .patch<ApiResponse<MyProfile>>(this.url, payload, { withCredentials: true })
      .pipe(map((res) => res.data));
  }

  uploadPhoto(file: File): Observable<{ image: string }> {
    const formData = new FormData();
    formData.append('file', file);
    return this.http
      .post<ApiResponse<{ image: string }>>(`${this.url}/photo`, formData, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  clearPhoto(): Observable<{ image: null }> {
    return this.http
      .delete<ApiResponse<{ image: null }>>(`${this.url}/photo`, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  updatePassword(payload: UpdateMyPasswordPayload): Observable<{ message: string; hasPassword: true }> {
    return this.http
      .patch<ApiResponse<{ message: string; hasPassword: true }>>(
        `${this.url}/password`,
        payload,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data));
  }
}
