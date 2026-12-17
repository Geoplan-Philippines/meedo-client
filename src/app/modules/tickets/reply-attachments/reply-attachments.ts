import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, input, model, signal, viewChild } from '@angular/core';
import { Observable, Subscription } from 'rxjs';

import { apiErrorMessage } from '../../../shared/utils/api-error.utils';
import { ACCEPTED_ATTACHMENT_TYPES, formatFileSize } from '../../public/shared/public-attachment.utils';
import { TicketAttachmentItem } from '../models/ticket-attachment.model';
import { MAX_REPLY_ATTACHMENTS, MAX_REPLY_ATTACHMENT_BYTES } from '../tickets.constants';

interface PendingUpload {
  id: number;
  name: string;
}

/**
 * Files on a reply to the client: removable chips above a footer with the
 * attach button. The send button is projected into that footer. Each file
 * uploads as soon as it is picked; hold sending while `uploading` is true.
 */
@Component({
  selector: 'app-reply-attachments',
  templateUrl: './reply-attachments.html',
  styleUrl: './reply-attachments.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReplyAttachments {
  /** Null hides the attach button. */
  readonly upload = input<((file: File) => Observable<TicketAttachmentItem>) | null>(null);
  readonly disabled = input(false);
  readonly attachments = model<TicketAttachmentItem[]>([]);
  readonly uploading = model(false);

  readonly acceptedTypes = ACCEPTED_ATTACHMENT_TYPES;
  readonly maxFiles = MAX_REPLY_ATTACHMENTS;
  readonly size = formatFileSize;
  readonly pending = signal<PendingUpload[]>([]);
  readonly errors = signal<string[]>([]);
  readonly count = computed(() => this.attachments().length + this.pending().length);

  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');
  private readonly attachButton = viewChild<ElementRef<HTMLButtonElement>>('attachButton');
  private readonly injector = inject(Injector);
  private readonly requests = new Map<number, Subscription>();
  private nextId = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.requests.forEach((request) => request.unsubscribe()));
  }

  onFilesPicked(): void {
    const picker = this.fileInput()?.nativeElement;
    if (!picker) return;
    this.addFiles([...(picker.files ?? [])]);
    // Lets the same file be picked again after it was removed or failed.
    picker.value = '';
  }

  addFiles(files: File[]): void {
    if (this.disabled() || !files.length) return;
    const errors: string[] = [];
    const accepted: File[] = [];
    for (const file of files) {
      if (file.size > MAX_REPLY_ATTACHMENT_BYTES) {
        errors.push(`${file.name} is ${formatFileSize(file.size)}. The limit is ${MAX_REPLY_ATTACHMENT_BYTES / (1024 * 1024)} MB per file.`);
      } else if (!file.size) {
        errors.push(`${file.name} is empty.`);
      } else {
        accepted.push(file);
      }
    }
    const room = this.maxFiles - this.count();
    if (accepted.length > room) errors.push(`You can attach up to ${this.maxFiles} files.`);
    this.errors.set(errors);
    accepted.slice(0, room).forEach((file) => this.start(file));
  }

  cancel(id: number): void {
    this.requests.get(id)?.unsubscribe();
    this.settle(id);
    this.focusAttach();
  }

  remove(attachment: TicketAttachmentItem): void {
    this.attachments.update((current) => current.filter((item) => item !== attachment));
    this.errors.set([]);
    this.focusAttach();
  }

  /** Drops every file, including ones still uploading. */
  clear(): void {
    this.requests.forEach((request) => request.unsubscribe());
    this.requests.clear();
    this.pending.set([]);
    this.errors.set([]);
    this.attachments.set([]);
    this.uploading.set(false);
  }

  private start(file: File): void {
    const upload = this.upload();
    if (!upload) return;
    const id = this.nextId++;
    this.pending.update((current) => [...current, { id, name: file.name }]);
    this.uploading.set(true);
    const request = upload(file).subscribe({
      next: (attachment) => {
        this.attachments.update((current) => [...current, attachment]);
        this.settle(id);
      },
      error: (error: unknown) => {
        this.errors.update((current) => [...current, `${file.name}: ${apiErrorMessage(error, 'The upload failed. Try again.')}`]);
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

  /** The chip that had focus is gone, so keep keyboard users in the composer. */
  private focusAttach(): void {
    afterNextRender(() => this.attachButton()?.nativeElement.focus(), { injector: this.injector });
  }
}
