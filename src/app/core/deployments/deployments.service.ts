import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { environment } from '../../../environments/environment.dev';
import { toHttpParams } from '../../shared/data/page-query';
import { ApiResponse } from '../../shared/interface/api-response.interface';
import {
  AddDeployedEmployeePayload,
  CreateDeploymentPayload,
  Deployment,
  DeploymentClientOption,
  DeploymentDetail,
  DeploymentQuery,
  SaveDeploymentPayload,
  UpdateDeployedEmployeePayload,
} from './deployment.model';

/**
 * Client deployments and the people deployed under them. Listing client
 * options is open to every member (for "Working for" filters); everything
 * else is for owners and admins.
 */
@Injectable({ providedIn: 'root' })
export class DeploymentsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/deployments`;

  getDeployments(query: DeploymentQuery = {}): Observable<Deployment[]> {
    return this.http
      .get<ApiResponse<Deployment[]>>(this.baseUrl, {
        params: toHttpParams({ clientId: query.clientId, includeArchived: query.includeArchived || null }),
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  /** Clients that have at least one deployment. */
  getClientOptions(): Observable<DeploymentClientOption[]> {
    return this.http
      .get<ApiResponse<DeploymentClientOption[]>>(`${this.baseUrl}/client-options`, { withCredentials: true })
      .pipe(map((res) => res.data));
  }

  getDeployment(id: string): Observable<DeploymentDetail> {
    return this.http
      .get<ApiResponse<DeploymentDetail>>(`${this.baseUrl}/${id}`, { withCredentials: true })
      .pipe(map((res) => res.data));
  }

  createDeployment(payload: CreateDeploymentPayload): Observable<DeploymentDetail> {
    return this.http
      .post<ApiResponse<DeploymentDetail>>(this.baseUrl, payload, { withCredentials: true })
      .pipe(map((res) => res.data));
  }

  updateDeployment(id: string, payload: SaveDeploymentPayload): Observable<DeploymentDetail> {
    return this.http
      .patch<ApiResponse<DeploymentDetail>>(`${this.baseUrl}/${id}`, payload, { withCredentials: true })
      .pipe(map((res) => res.data));
  }

  archiveDeployment(id: string): Observable<DeploymentDetail> {
    return this.http
      .post<ApiResponse<DeploymentDetail>>(`${this.baseUrl}/${id}/archive`, {}, { withCredentials: true })
      .pipe(map((res) => res.data));
  }

  restoreDeployment(id: string): Observable<DeploymentDetail> {
    return this.http
      .post<ApiResponse<DeploymentDetail>>(`${this.baseUrl}/${id}/restore`, {}, { withCredentials: true })
      .pipe(map((res) => res.data));
  }

  addDeployedEmployee(deploymentId: string, payload: AddDeployedEmployeePayload): Observable<DeploymentDetail> {
    return this.http
      .post<ApiResponse<DeploymentDetail>>(`${this.baseUrl}/${deploymentId}/members`, payload, { withCredentials: true })
      .pipe(map((res) => res.data));
  }

  updateDeployedEmployee(
    deploymentId: string,
    memberId: string,
    payload: UpdateDeployedEmployeePayload,
  ): Observable<DeploymentDetail> {
    return this.http
      .patch<ApiResponse<DeploymentDetail>>(`${this.baseUrl}/${deploymentId}/members/${memberId}`, payload, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  removeDeployedEmployee(deploymentId: string, memberId: string): Observable<DeploymentDetail> {
    return this.http
      .delete<ApiResponse<DeploymentDetail>>(`${this.baseUrl}/${deploymentId}/members/${memberId}`, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }
}
