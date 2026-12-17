import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, finalize } from 'rxjs';

import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';

import { absoluteAppUrl } from '../../../shared/utils/absolute-url';
import { apiErrorMessage } from '../../../shared/utils/api-error.utils';
import { copyText } from '../../crm/shared/copy-text';
import { Ticket, TrackingLinkState } from '../models/ticket.model';
import { TicketsService } from '../services/tickets.service';

type TrackingAction = 'resend' | 'rotate' | 'revoke';

/**
 * Who asked for a client ticket, and the private link they follow it with.
 * Anyone who can open the ticket can copy an active link; changing it follows
 * the same rule as editing the ticket. Toasts go to the page's MessageService.
 */
@Component({
  selector: 'app-ticket-requester-section',
  imports: [ButtonModule, ConfirmDialogModule],
  // Own instance, so other confirm dialogs on the page don't answer this one.
  providers: [ConfirmationService],
  templateUrl: './ticket-requester-section.html',
  styleUrl: './ticket-requester-section.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TicketRequesterSection {
  private readonly ticketsService = inject(TicketsService);
  private readonly messages = inject(MessageService);
  private readonly confirmation = inject(ConfirmationService);
  private readonly destroyRef = inject(DestroyRef);

  readonly ticket = input.required<Ticket>();
  readonly canManage = input(false);
  readonly trackingChanged = output<TrackingLinkState>();

  readonly busy = signal<TrackingAction | null>(null);

  /** The shareable link; null while it is revoked. */
  readonly trackingUrl = computed(() => {
    const { trackingUrl, trackingRevokedAt } = this.ticket();
    return trackingUrl && !trackingRevokedAt ? absoluteAppUrl(trackingUrl) : null;
  });

  copyLink(): void {
    void copyText(this.trackingUrl() ?? '').then((copied) =>
      this.messages.add(
        copied
          ? { severity: 'success', summary: 'Tracking link copied' }
          : { severity: 'error', summary: 'Link not copied', detail: 'Your browser blocked the clipboard. Try again.' },
      ),
    );
  }

  resend(): void {
    this.run('resend', this.ticketsService.resendTrackingLink(this.ticket().id), 'Email not sent', (result) => {
      this.messages.add(
        result.sent
          ? { severity: 'success', summary: 'Tracking link sent', detail: `Sent to ${this.ticket().requesterEmail}.` }
          : { severity: 'error', summary: 'Email not sent', detail: result.error || 'Copy the link and send it yourself.' },
      );
    });
  }

  confirmRotate(): void {
    // With no active link there is nothing to break, so no warning either.
    if (!this.trackingUrl()) return this.rotate();
    this.confirmation.confirm({
      header: 'Rotate tracking link?',
      message: 'The current link stops working immediately. Send the new one to the client so they can still follow this ticket.',
      icon: 'pi pi-exclamation-triangle',
      acceptButtonProps: { label: 'Rotate link' },
      rejectButtonProps: { label: 'Cancel', severity: 'secondary', text: true },
      accept: () => this.rotate(),
    });
  }

  confirmRevoke(): void {
    this.confirmation.confirm({
      header: 'Revoke tracking link?',
      message: 'The client can no longer open this ticket or reply to it until you create a new link.',
      icon: 'pi pi-exclamation-triangle',
      acceptButtonProps: { label: 'Revoke', severity: 'danger' },
      rejectButtonProps: { label: 'Cancel', severity: 'secondary', text: true },
      accept: () => this.revoke(),
    });
  }

  rotate(): void {
    this.run('rotate', this.ticketsService.rotateTrackingLink(this.ticket().id), 'Link not changed', (link) => {
      this.trackingChanged.emit(link);
      this.messages.add({ severity: 'success', summary: 'New tracking link ready', detail: 'Copy it or resend the email.' });
    });
  }

  revoke(): void {
    this.run('revoke', this.ticketsService.revokeTrackingLink(this.ticket().id), 'Link not revoked', (link) => {
      this.trackingChanged.emit(link);
      this.messages.add({ severity: 'success', summary: 'Tracking link revoked' });
    });
  }

  private run<T>(action: TrackingAction, request: Observable<T>, failure: string, done: (result: T) => void): void {
    if (this.busy() || !this.canManage()) return;
    this.busy.set(action);
    request
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.busy.set(null)))
      .subscribe({
        next: done,
        error: (err: unknown) => this.messages.add({ severity: 'error', summary: failure, detail: apiErrorMessage(err, 'Try again.') }),
      });
  }
}
