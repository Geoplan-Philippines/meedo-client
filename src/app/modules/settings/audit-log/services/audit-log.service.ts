import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { environment } from '../../../../../environments/environment.dev';
import { PaginatedApiResponse } from '../../../../shared/interface/paginated-response.interface';
import { toHttpParams } from '../../../../shared/data/page-query';
import { AuditLogEntry, AuditLogExportFilters, AuditLogListQuery } from '../models/audit-log.model';

@Injectable({ providedIn: 'root' })
export class AuditLogService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/audit-log`;

  list(query: AuditLogListQuery): Observable<PaginatedApiResponse<AuditLogEntry>> {
    return this.http.get<PaginatedApiResponse<AuditLogEntry>>(this.baseUrl, {
      params: toHttpParams(query),
      withCredentials: true,
    });
  }

  export(filters: AuditLogExportFilters, filename?: string): Observable<void> {
    return this.http
      .get(`${this.baseUrl}/export`, {
        params: toHttpParams(filters),
        responseType: 'blob',
        withCredentials: true,
      })
      .pipe(
        map((blob) => {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = filename ?? `audit-log-${this.todayString()}.xlsx`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
        }),
      );
  }

  private todayString(): string {
    const d = new Date();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
  }
}
