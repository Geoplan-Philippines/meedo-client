import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, catchError, map, of, tap } from 'rxjs';

import { environment } from '../../../../environments/environment.dev';
import { ApiResponse } from '../../../shared/interface/api-response.interface';
import {
  OnboardingContent,
  OnboardingGuideResponse,
  OnboardingStatusResponse,
} from '../models/onboarding.model';

@Injectable({ providedIn: 'root' })
export class OnboardingService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/onboarding`;

  private readonly _status = signal<OnboardingStatusResponse | null>(null);
  readonly status = this._status.asReadonly();

  getGuide(): Observable<OnboardingGuideResponse> {
    return this.http
      .get<ApiResponse<OnboardingGuideResponse>>(`${this.baseUrl}/guide`, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  loadStatus(): Observable<OnboardingStatusResponse | null> {
    return this.http
      .get<ApiResponse<OnboardingStatusResponse>>(`${this.baseUrl}/status`, {
        withCredentials: true,
      })
      .pipe(
        map((res) => res.data),
        tap((status) => this._status.set(status)),
        catchError(() => of(null)),
      );
  }

  complete(bio?: string | null): Observable<OnboardingStatusResponse & { bio: string | null }> {
    return this.http
      .post<ApiResponse<OnboardingStatusResponse & { bio: string | null }>>(
        `${this.baseUrl}/complete`,
        bio !== undefined ? { bio } : {},
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data),
        tap((res) => this._status.set(res)),
      );
  }

  dismiss(): Observable<OnboardingStatusResponse> {
    return this.http
      .post<ApiResponse<OnboardingStatusResponse>>(
        `${this.baseUrl}/dismiss`,
        {},
        { withCredentials: true },
      )
      .pipe(
        map((res) => res.data),
        tap((res) => this._status.set(res)),
      );
  }

  updateMyBio(bio: string | null): Observable<{ bio: string | null }> {
    return this.http
      .patch<ApiResponse<{ bio: string | null }>>(
        `${this.baseUrl}/me/bio`,
        { bio },
        { withCredentials: true },
      )
      .pipe(map((res) => res.data));
  }

  uploadMyPhoto(file: File): Observable<{ image: string }> {
    const formData = new FormData();
    formData.append('file', file);
    return this.http
      .post<ApiResponse<{ image: string }>>(
        `${this.baseUrl}/me/photo`,
        formData,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data));
  }

  getSettings(): Observable<OnboardingContent> {
    return this.http
      .get<ApiResponse<OnboardingContent>>(`${this.baseUrl}/settings`, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  updateSettings(content: OnboardingContent): Observable<OnboardingContent> {
    return this.http
      .put<ApiResponse<OnboardingContent>>(`${this.baseUrl}/settings`, content, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  resetDefaults(): Observable<OnboardingContent> {
    return this.http
      .post<ApiResponse<OnboardingContent>>(
        `${this.baseUrl}/settings/reset-defaults`,
        {},
        { withCredentials: true },
      )
      .pipe(map((res) => res.data));
  }

  clearCachedStatus(): void {
    this._status.set(null);
  }
}
