import { HttpClient, HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, from, map, switchMap, throwError } from 'rxjs';

import { environment } from '../../../../../environments/environment.dev';
import { toHttpParams } from '../../../../shared/data/page-query';
import { ApiResponse } from '../../../../shared/interface/api-response.interface';
import { DeploymentReport, DeploymentReportFormat, DeploymentReportQuery } from '../models/deployment-report.model';

@Injectable({ providedIn: 'root' })
export class DeploymentReportService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/deployment-report`;

  getReport(query: DeploymentReportQuery): Observable<DeploymentReport> {
    return this.http
      .get<ApiResponse<DeploymentReport>>(this.baseUrl, { params: toHttpParams({ ...query }), withCredentials: true })
      .pipe(map((res) => res.data));
  }

  /** The PDF or Excel file for the same filters. Each download is audited. */
  exportReport(query: DeploymentReportQuery, format: DeploymentReportFormat): Observable<HttpResponse<Blob>> {
    return this.http
      .get(`${this.baseUrl}/export.${format}`, {
        params: toHttpParams({ ...query }),
        responseType: 'blob',
        observe: 'response',
        withCredentials: true,
      })
      .pipe(catchError((err: unknown) => from(withJsonErrorBody(err)).pipe(switchMap((parsed) => throwError(() => parsed)))));
  }
}

/** File requests get their error body as a Blob; read it so the API's message can be shown. */
async function withJsonErrorBody(err: unknown): Promise<unknown> {
  if (!(err instanceof HttpErrorResponse) || !(err.error instanceof Blob)) return err;
  try {
    const error: unknown = JSON.parse(await err.error.text());
    return new HttpErrorResponse({
      error,
      headers: err.headers,
      status: err.status,
      statusText: err.statusText,
      url: err.url ?? undefined,
    });
  } catch {
    return err;
  }
}
