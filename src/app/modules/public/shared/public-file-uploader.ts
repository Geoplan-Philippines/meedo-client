import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, input, model, signal, viewChild } from '@angular/core';
import { Observable, Subscription } from 'rxjs';

import { MAX_PUBLIC_ATTACHMENTS, MAX_PUBLIC_ATTACHMENT_BYTES, PublicTicketAttachment } from '../services/public-ticketing.service';
import { ACCEPTED_ATTACHMENT_TYPES, formatFileSize, isPreviewableImage } from './public-attachment.utils';
import { publicErrorMessage } from './public-error';

interface PendingUpload {
  id: number;
  name: string;
  bytes: number;
}

/**
 * Uploads each file as soon as it is chosen and keeps the stored results in
 * `attachments`. Set `attachments` to [] to clear the list after sending.
 */
@Component({
  selector: 'app-public-file-uploader',
  templateUrl: './public-file-uploader.html',
  styleUrl: './public-file-uploader.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PublicFileUploader {
  readonly upload = input.required<(file: File) => Observable<PublicTicketAttachment>>();
  readonly inputId = input('public-files');
  readonly disabled = input(false);
  readonly attachments = model<PublicTicketAttachment[]>([]);
  /** True while any file is on its way. Hold the send button until it clears. */
  readonly uploading = model(false);

  readonly acceptedTypes = ACCEPTED_ATTACHMENT_TYPES;
  readonly maxFiles = MAX_PUBLIC_ATTACHMENTS;
  readonly maxSizeLabel = `${MAX_PUBLIC_ATTACHMENT_BYTES / (1024 * 1024)} MB`;
  readonly size = formatFileSize;
  readonly isImage = isPreviewableImage;

  readonly pending = signal<PendingUpload[]>([]);
  readonly errors = signal<string[]>([]);
  readonly isDragging = signal(false);
  readonly count = computed(() => this.attachments().length + this.pending().length);

  private readonly fileInput = viewChild.required<ElementRef<HTMLInputElement>>('fileInput');
  private readonly injector = inject(Injector);
  private readonly requests = new Map<number, Subscription>();
  private nextId = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.requests.forEach((request) => request.unsubscribe()));
  }

  onFilesPicked(): void {
    const picker = this.fileInput().nativeElement;
    this.addFiles([...(picker.files ?? [])]);
    // Lets the same file be picked again after it was removed or failed.
    picker.value = '';
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    if (!this.disabled()) this.isDragging.set(true);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.isDragging.set(false);
    this.addFiles([...(event.dataTransfer?.files ?? [])]);
  }

  addFiles(files: File[]): void {
    if (this.disabled() || !files.length) return;
    const errors: string[] = [];
    const accepted: File[] = [];
    const room = this.maxFiles - this.count();

    for (const file of files) {
      if (file.size > MAX_PUBLIC_ATTACHMENT_BYTES) {
        errors.push(`${file.name} is ${formatFileSize(file.size)}. The limit is ${this.maxSizeLabel} per file.`);
      } else if (!file.size) {
        errors.push(`${file.name} is empty.`);
      } else {
        accepted.push(file);
      }
    }
    if (accepted.length > room) errors.push(`You can attach up to ${this.maxFiles} files.`);

    this.errors.set(errors);
    accepted.slice(0, room).forEach((file) => this.start(file));
  }

  cancel(id: number): void {
    this.requests.get(id)?.unsubscribe();
    this.settle(id);
    this.focusInput();
  }

  remove(attachment: PublicTicketAttachment): void {
    this.attachments.update((current) => current.filter((item) => item !== attachment));
    this.errors.set([]);
    this.focusInput();
  }

  private focusInput(): void {
    afterNextRender(() => this.fileInput().nativeElement.focus(), { injector: this.injector });
  }

  private start(file: File): void {
    const id = this.nextId++;
    this.pending.update((current) => [...current, { id, name: file.name, bytes: file.size }]);
    this.uploading.set(true);

    const request = this.upload()(file).subscribe({
      next: (attachment) => {
        this.attachments.update((current) => [...current, attachment]);
        this.settle(id);
      },
      error: (error: unknown) => {
        const reason = publicErrorMessage(error, 'The upload failed. Try again.');
        this.errors.update((current) => [...current, `${file.name}: ${reason}`]);
        this.settle(id);
      },
    });
    if (!request.closed) this.requests.set(id, request);
  }

  private settle(id: number): void {
    this.requests.delete(id);
    this.pending.update((current) => current.filter((item) => item.id !== id));
    this.uploading.set(this.pending().length > 0);
  }
}
