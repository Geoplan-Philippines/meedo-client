import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { SkeletonModule } from 'primeng/skeleton';
import { TextareaModule } from 'primeng/textarea';

import { PublicTicketAttachment, PublicTicketingService, TICKET_TEXT_MAX_LENGTH, TrackedTicket } from '../services/public-ticketing.service';
import { PublicAttachmentList } from '../shared/public-attachment-list';
import { isNotFound, publicErrorMessage } from '../shared/public-error';
import { PublicFileUploader } from '../shared/public-file-uploader';
import { PublicMarkdown } from '../shared/public-markdown';
import { PublicPortalHeader } from '../shared/public-portal-header';

type PageState =
  | { status: 'loading' }
  | { status: 'invalid' }
  | { status: 'error'; message: string }
  | { status: 'ready'; ticket: TrackedTicket };

/** The client's private page for one ticket. The token is never shown on the page. */
@Component({
  selector: 'app-ticket-tracker',
  imports: [
    DatePipe, ReactiveFormsModule, ButtonModule, SkeletonModule, TextareaModule,
    PublicAttachmentList, PublicFileUploader, PublicMarkdown, PublicPortalHeader,
  ],
  templateUrl: './ticket-tracker.html',
  styleUrls: ['../shared/public-page.css', './ticket-tracker.css'],
  host: { class: 'ds-touch' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TicketTrackerPage {
  private readonly ticketing = inject(PublicTicketingService);
  private readonly title = inject(Title);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly token = inject(ActivatedRoute).snapshot.paramMap.get('token') ?? '';

  readonly maxLength = TICKET_TEXT_MAX_LENGTH;
  readonly dateFormat = 'MMM d, y, h:mm a';

  readonly state = signal<PageState>({ status: 'loading' });

  readonly reply = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/\S/), Validators.maxLength(TICKET_TEXT_MAX_LENGTH)],
  });
  private readonly replyText = toSignal(this.reply.valueChanges, { initialValue: '' });
  readonly replyLength = computed(() => this.replyText().length);
  readonly attachments = signal<PublicTicketAttachment[]>([]);
  readonly isUploading = signal(false);
  readonly isSending = signal(false);
  readonly replyError = signal('');

  readonly reopenReason = new FormControl('', { nonNullable: true, validators: Validators.maxLength(TICKET_TEXT_MAX_LENGTH) });
  readonly isReopenExpanded = signal(false);
  readonly isReopening = signal(false);
  readonly reopenError = signal('');

  readonly isRefreshing = signal(false);
  readonly refreshError = signal('');
  /** Read out by screen readers after an action changes the page. */
  readonly announcement = signal('');

  /** One action at a time, so a refresh can't overwrite a reply that is being sent. */
  readonly isBusy = computed(() => this.isRefreshing() || this.isUploading() || this.isSending() || this.isReopening());

  readonly uploadFile = (file: File) => this.ticketing.uploadTrackAttachment(this.token, file);

  private readonly replyHeading = viewChild<ElementRef<HTMLElement>>('replyHeading');
  private readonly reopenInput = viewChild<ElementRef<HTMLElement>>('reopenInput');
  private readonly reopenButton = viewChild<ElementRef<HTMLElement>>('reopenButton');

  constructor() {
    this.title.setTitle('Track your ticket');
    this.load();
  }

  load(): void {
    this.state.set({ status: 'loading' });
    this.ticketing.getTrackedTicket(this.token).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (ticket) => this.showTicket(ticket),
      error: (error: unknown) => this.state.set(
        isNotFound(error)
          ? { status: 'invalid' }
          : { status: 'error', message: publicErrorMessage(error, 'Your ticket could not be loaded. Try again.') },
      ),
    });
  }

  /** Checks for news in place, keeping the ticket and any unsent reply on screen. */
  refresh(): void {
    if (this.isBusy()) return;
    this.isRefreshing.set(true);
    this.refreshError.set('');
    this.announcement.set('');
    this.ticketing.getTrackedTicket(this.token).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (ticket) => {
        this.isRefreshing.set(false);
        this.showTicket(ticket);
        this.announcement.set('Ticket is up to date.');
      },
      error: (error: unknown) => {
        this.isRefreshing.set(false);
        if (isNotFound(error)) this.state.set({ status: 'invalid' });
        else this.refreshError.set(publicErrorMessage(error, 'The ticket could not be refreshed. Try again.'));
      },
    });
  }

  sendReply(): void {
    if (this.isBusy()) return;
    this.replyError.set('');
    if (this.reply.invalid) {
      this.reply.markAsTouched();
      return;
    }

    const attachments = this.attachments();
    this.isSending.set(true);
    this.announcement.set('');
    this.ticketing
      .replyToTicket(this.token, { body: this.reply.value.trim(), ...(attachments.length && { attachments }) })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (comment) => {
          this.isSending.set(false);
          this.state.update((state) => state.status !== 'ready' ? state : {
            status: 'ready',
            ticket: { ...state.ticket, updatedAt: comment.createdAt, comments: [...state.ticket.comments, comment] },
          });
          this.reply.reset();
          this.attachments.set([]);
          this.announcement.set('Your reply was sent.');
        },
        error: (error: unknown) => {
          this.isSending.set(false);
          this.replyError.set(publicErrorMessage(error, 'Your reply could not be sent. Try again.'));
        },
      });
  }

  expandReopen(): void {
    this.isReopenExpanded.set(true);
    this.focusAfterRender(this.reopenInput);
  }

  cancelReopen(): void {
    this.isReopenExpanded.set(false);
    this.reopenError.set('');
    this.focusAfterRender(this.reopenButton);
  }

  reopen(): void {
    if (this.isBusy() || this.reopenReason.invalid) return;
    const reason = this.reopenReason.value.trim();
    this.isReopening.set(true);
    this.reopenError.set('');
    this.announcement.set('');
    this.ticketing.reopenTicket(this.token, reason ? { reason } : {}).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (ticket) => {
        this.isReopening.set(false);
        this.isReopenExpanded.set(false);
        this.reopenReason.reset();
        this.showTicket(ticket);
        this.announcement.set('The ticket is open again. You can reply below.');
        this.focusAfterRender(this.replyHeading);
      },
      error: (error: unknown) => {
        this.isReopening.set(false);
        this.reopenError.set(publicErrorMessage(error, 'The ticket could not be reopened. Try again.'));
      },
    });
  }

  private showTicket(ticket: TrackedTicket): void {
    this.title.setTitle(`Ticket #${ticket.ticketNumber} | ${ticket.organization.name}`);
    this.state.set({ status: 'ready', ticket });
  }

  /** The control that was just used is gone, so focus moves to what replaced it. */
  private focusAfterRender(target: () => ElementRef<HTMLElement> | undefined): void {
    afterNextRender(() => target()?.nativeElement.focus(), { injector: this.injector });
  }
}
