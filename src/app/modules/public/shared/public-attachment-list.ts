import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { PublicTicketAttachment } from '../services/public-ticketing.service';
import { formatFileSize, isPreviewableImage } from './public-attachment.utils';

/** Files on a reply: images as thumbnails, the rest as named links. */
@Component({
  selector: 'app-public-attachment-list',
  template: `
    <ul class="files" aria-label="Attachments">
      @for (file of attachments(); track $index) {
        <li>
          @if (isImage(file)) {
            <a class="image" [href]="file.url" target="_blank" rel="noopener noreferrer">
              <img [src]="file.url" [alt]="file.name" loading="lazy" />
            </a>
          } @else {
            <a class="file" [href]="file.url" target="_blank" rel="noopener noreferrer">
              <i class="pi pi-file" aria-hidden="true"></i>
              <span class="name">{{ file.name }}</span>
              <span class="size ds-mono">{{ size(file.bytes) }}</span>
            </a>
          }
        </li>
      }
    </ul>
  `,
  styles: `
    .files {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li { min-width: 0; max-width: 100%; }
    a:focus-visible {
      outline: var(--focus-ring-width) solid var(--ring);
      outline-offset: var(--focus-ring-offset);
    }
    .image { display: block; }
    .image img {
      width: auto;
      min-width: 2.75rem;
      max-width: 100%;
      height: 7rem;
      object-fit: cover;
      border: 1px solid var(--border);
      border-radius: var(--radius);
    }
    .file {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      min-height: 2.75rem;
      padding: 0.375rem 0.75rem;
      font-size: 0.875rem;
      color: var(--text-heading);
      background: var(--page);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      transition: background-color var(--transition-fast);
    }
    .file:hover { background: var(--hover); }
    .file .pi { color: var(--text-faint); }
    .name { min-width: 0; overflow-wrap: anywhere; }
    .size {
      flex-shrink: 0;
      font-size: 0.75rem;
      color: var(--text-muted);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PublicAttachmentList {
  readonly attachments = input.required<PublicTicketAttachment[]>();

  readonly isImage = isPreviewableImage;
  readonly size = formatFileSize;
}
