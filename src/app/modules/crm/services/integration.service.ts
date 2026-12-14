import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment.dev';
import { cacheContext } from '../../../core/http/api-cache';
import { ApiResponse } from '../../../shared/interface/api-response.interface';
import { PaginatedApiResponse } from '../../../shared/interface/paginated-response.interface';
import { PageQuery, toHttpParams } from '../../../shared/data/page-query';
import { ListStateConfig } from '../../../shared/data/url-list-state';
import { AuthService } from '../../../core/auth/auth.service';
import {
  IntegrationKeySecret,
  WebsiteIntegration,
  WebhookDelivery,
  WebhookEndpoint,
  WebhookEndpointSecret,
  readOrganizationSlug,
} from '../models/integration.model';

/** The API always returns deliveries newest first and accepts no sort field or filter. */
export const WEBHOOK_DELIVERIES_LIST: ListStateConfig = { pageSize: 25 };

const EMPTY_SITE: WebsiteIntegration = {
  slug: '',
  hasKey: false,
  prefix: null,
  createdAt: null,
  lastUsedAt: null,
};

@Injectable({ providedIn: 'root' })
export class IntegrationService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly keyUrl = `${environment.apiBaseUrl}/settings/website/integration-key`;
  private readonly webhooksUrl = `${environment.apiBaseUrl}/settings/website/webhooks`;
  readonly docsUrl = `${environment.apiBaseUrl}/docs/integration.md`;
  readonly apiBaseUrl = environment.apiBaseUrl;

  /** Key state of the active organization; the payload carries no slug or last-used time. */
  getWebsite(): Observable<WebsiteIntegration> {
    return this.http
      .get<ApiResponse<Partial<WebsiteIntegration>>>(this.keyUrl, {
        context: cacheContext('crm'),
        withCredentials: true,
      })
      .pipe(map((response) => ({ ...EMPTY_SITE, ...response.data })));
  }

  getOrganizationSlug(): Observable<string> {
    const organizationId = this.auth.organizationId();
    return this.http
      .get<unknown>(`${environment.apiBaseUrl}/auth/organization/get-full-organization`, {
        params: organizationId ? { organizationId } : {},
        withCredentials: true,
      })
      .pipe(map(readOrganizationSlug));
  }

  /** Creates the key, or replaces the current one. The full key is returned only here. */
  issueKey(): Observable<IntegrationKeySecret> {
    return this.http
      .post<ApiResponse<IntegrationKeySecret>>(this.keyUrl, {}, { withCredentials: true })
      .pipe(map((response) => response.data));
  }

  revokeKey(): Observable<void> {
    return this.http
      .delete<ApiResponse<unknown>>(this.keyUrl, { withCredentials: true })
      .pipe(map(() => undefined));
  }

  getGuide(): Observable<string> {
    return this.http.get(this.docsUrl, { responseType: 'text', withCredentials: true });
  }

  listWebhooks(): Observable<WebhookEndpoint[]> {
    return this.http
      .get<ApiResponse<WebhookEndpoint[]>>(this.webhooksUrl, {
        context: cacheContext('crm'),
        withCredentials: true,
      })
      .pipe(map((response) => response.data ?? []));
  }

  getWebhook(id: string): Observable<WebhookEndpoint> {
    return this.http
      .get<ApiResponse<WebhookEndpoint>>(`${this.webhooksUrl}/${id}`, {
        context: cacheContext('crm'),
        withCredentials: true,
      })
      .pipe(map((response) => response.data));
  }

  createWebhook(payload: { url: string; events: string[] }): Observable<WebhookEndpointSecret> {
    return this.http
      .post<ApiResponse<WebhookEndpointSecret>>(this.webhooksUrl, payload, { withCredentials: true })
      .pipe(map((response) => response.data));
  }

  updateWebhook(id: string, payload: { url?: string; events?: string[]; isEnabled?: boolean }): Observable<WebhookEndpoint> {
    return this.http
      .patch<ApiResponse<WebhookEndpoint>>(`${this.webhooksUrl}/${id}`, payload, { withCredentials: true })
      .pipe(map((response) => response.data));
  }

  deleteWebhook(id: string): Observable<void> {
    return this.http
      .delete<ApiResponse<unknown>>(`${this.webhooksUrl}/${id}`, { withCredentials: true })
      .pipe(map(() => undefined));
  }

  rotateWebhookSecret(id: string): Observable<WebhookEndpointSecret> {
    return this.http
      .post<ApiResponse<WebhookEndpointSecret>>(`${this.webhooksUrl}/${id}/rotate-secret`, {}, { withCredentials: true })
      .pipe(map((response) => response.data));
  }

  listDeliveries(id: string, { page, limit, search }: PageQuery): Observable<PaginatedApiResponse<WebhookDelivery>> {
    return this.http.get<PaginatedApiResponse<WebhookDelivery>>(`${this.webhooksUrl}/${id}/deliveries`, {
      params: toHttpParams({ page, limit, search }),
      context: cacheContext('crm'),
      withCredentials: true,
    });
  }
}
