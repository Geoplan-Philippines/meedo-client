import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { environment } from '../../../../environments/environment.dev';
import { ApiResponse } from '../../../shared/interface/api-response.interface';

/** Limits the server enforces on the public support and tracking endpoints. */
export const REQUESTER_NAME_MAX_LENGTH = 150;
export const REQUESTER_EMAIL_MAX_LENGTH = 255;
export const TICKET_TITLE_MAX_LENGTH = 200;
export const TICKET_TEXT_MAX_LENGTH = 5000;
export const MAX_PUBLIC_ATTACHMENTS = 5;
export const MAX_PUBLIC_ATTACHMENT_BYTES = 10 * 1024 * 1024;

export interface PublicTicketAttachment {
  url: string;
  name: string;
  mimeType: string;
  bytes: number;
  resourceType: 'image' | 'raw' | 'video';
}

export interface PublicOrganization {
  name: string;
  logo: string | null;
}

export interface PublicProject {
  id: string;
  name: string;
  workOrderNumber: string | null;
}

export interface PublicCategory {
  id: string;
  name: string;
  description: string | null;
}

export interface SupportLinkConfig {
  organization: PublicOrganization;
  client: { name: string };
  label: string;
  lockedProject: PublicProject | null;
  projects: PublicProject[];
  categories: PublicCategory[];
  hasDomainRestriction: boolean;
}

export interface SubmitSupportTicketPayload {
  requesterName: string;
  requesterEmail: string;
  title: string;
  description: string;
  /** Ignored by the server when the link is locked to a project. */
  projectId?: string | null;
  categoryId?: string | null;
  attachments?: PublicTicketAttachment[];
  /** Honeypot: people never see it, so a filled value marks a bot. */
  website?: string;
}

export interface SubmitSupportTicketResponse {
  ticketNumber: number;
  title: string;
  trackingToken: string;
  /** Absolute when the server knows the client URL, else a bare path. */
  trackingUrl: string;
  emailSent: boolean;
}

export interface PublicComment {
  id: string;
  body: string;
  attachments: PublicTicketAttachment[];
  createdAt: string;
  authorType: 'client' | 'staff';
  authorName: string;
}

export interface PublicTicketStatus {
  name: string;
  color: string | null;
  category: 'BACKLOG' | 'UNSTARTED' | 'STARTED' | 'COMPLETED' | 'CANCELED';
}

export interface TrackedTicket {
  organization: PublicOrganization;
  ticketNumber: number;
  title: string;
  /** Markdown. Files sent with the request are embedded in it. */
  description: string | null;
  projectName: string | null;
  clientName: string | null;
  requesterName: string | null;
  status: PublicTicketStatus | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  canReply: boolean;
  canReopen: boolean;
  reopenWindowEndsAt: string | null;
  comments: PublicComment[];
}

/**
 * The anonymous support and tracking endpoints. The token in the URL is the only
 * credential. GETs never opt into the response cache: clients must see live data.
 */
@Injectable({ providedIn: 'root' })
export class PublicTicketingService {
  private readonly http = inject(HttpClient);

  getSupportConfig(token: string): Observable<SupportLinkConfig> {
    return this.get(supportPath(token));
  }

  uploadSupportAttachment(token: string, file: File): Observable<PublicTicketAttachment> {
    return this.post(`${supportPath(token)}/attachments`, toFileForm(file));
  }

  submitSupportTicket(token: string, payload: SubmitSupportTicketPayload): Observable<SubmitSupportTicketResponse> {
    return this.post(`${supportPath(token)}/tickets`, payload);
  }

  getTrackedTicket(token: string): Observable<TrackedTicket> {
    return this.get(trackPath(token));
  }

  uploadTrackAttachment(token: string, file: File): Observable<PublicTicketAttachment> {
    return this.post(`${trackPath(token)}/attachments`, toFileForm(file));
  }

  replyToTicket(token: string, payload: { body: string; attachments?: PublicTicketAttachment[] }): Observable<PublicComment> {
    return this.post(`${trackPath(token)}/replies`, payload);
  }

  reopenTicket(token: string, payload: { reason?: string }): Observable<TrackedTicket> {
    return this.post(`${trackPath(token)}/reopen`, payload);
  }

  private get<T>(path: string): Observable<T> {
    return this.http.get<ApiResponse<T>>(`${environment.apiBaseUrl}${path}`).pipe(map((res) => res.data));
  }

  private post<T>(path: string, body: unknown): Observable<T> {
    return this.http.post<ApiResponse<T>>(`${environment.apiBaseUrl}${path}`, body).pipe(map((res) => res.data));
  }
}

const supportPath = (token: string): string => `/public/support/${encodeURIComponent(token)}`;
const trackPath = (token: string): string => `/public/track/${encodeURIComponent(token)}`;

function toFileForm(file: File): FormData {
  const form = new FormData();
  form.append('file', file);
  return form;
}
