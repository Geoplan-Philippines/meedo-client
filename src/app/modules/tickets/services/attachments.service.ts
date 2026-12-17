import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, firstValueFrom, map } from 'rxjs';

import { environment } from '../../../../environments/environment.dev';
import { ApiResponse } from '../../../shared/interface/api-response.interface';
import { UploadedAttachment } from '../../../shared/ui/markdown-editor/markdown-editor';
import { TicketAttachmentItem } from '../models/ticket-attachment.model';

/**
 * Uploads ticket files to the tickets attachment endpoint, which hosts them on
 * Cloudinary and returns a URL.
 */
@Injectable({ providedIn: 'root' })
export class TicketAttachmentsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/tickets/attachments`;

  /** Description attachments: the shared markdown editor's `[upload]` handler. */
  upload(file: File): Promise<UploadedAttachment> {
    return firstValueFrom(this.uploadItem(file));
  }

  /** Files on a client reply. Unsubscribing cancels the upload. */
  uploadItem(file: File): Observable<TicketAttachmentItem> {
    const form = new FormData();
    form.append('file', file);

    return this.http
      .post<ApiResponse<TicketAttachmentItem>>(this.baseUrl, form, { withCredentials: true })
      .pipe(map((res) => res.data));
  }
}
