import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Observable, Subscription, finalize } from 'rxjs';

import { ConfirmationService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { SkeletonModule } from 'primeng/skeleton';
import { ToggleSwitchModule } from 'primeng/toggleswitch';

import { EmptyState } from '../../../../shared/ui/empty-state/empty-state';
import { absoluteAppUrl } from '../../../../shared/utils/absolute-url';
import { apiErrorMessage } from '../../../../shared/utils/api-error.utils';
import { copyText } from '../../../crm/shared/copy-text';
import { IntakeLinkFormDialog } from '../intake-link-form-dialog/intake-link-form-dialog';
import { IntakeLink } from '../models/intake-link.model';
import { IntakeLinksService } from '../services/intake-links.service';

/** How long a button reads "Copied". */
const COPIED_MS = 2000;

/**
 * The public support links of a client, or of one project when `projectId` is
 * set. Feedback shows inside the panel, so it works on pages without a toast.
 * `compact` adds its own heading and create button, for use inside a drawer.
 */
@Component({
  selector: 'app-intake-links-panel',
  imports: [FormsModule, ButtonModule, ConfirmDialogModule, SkeletonModule, ToggleSwitchModule, EmptyState, IntakeLinkFormDialog],
  // Own instance, so other confirm dialogs on the page don't answer this one.
  providers: [ConfirmationService],
  templateUrl: './intake-links-panel.html',
  styleUrl: './intake-links-panel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IntakeLinksPanel {
  private readonly linksService = inject(IntakeLinksService);
  private readonly confirmation = inject(ConfirmationService);
  private readonly destroyRef = inject(DestroyRef);

  readonly clientId = input.required<string>();
  readonly projectId = input<string | null>(null);
  readonly isAdmin = input(false);
  readonly compact = input(false);

  readonly links = signal<IntakeLink[]>([]);
  readonly isLoading = signal(false);
  readonly loadFailed = signal(false);
  /** The link with a request under way. */
  readonly busyId = signal<string | null>(null);
  readonly copiedId = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  /** Read out by screen readers after an action. */
  readonly notice = signal('');
  readonly formVisible = signal(false);
  readonly editing = signal<IntakeLink | null>(null);

  private loading: Subscription | null = null;
  private copiedTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    effect(() => {
      this.clientId();
      this.projectId();
      this.isAdmin();
      untracked(() => {
        this.links.set([]);
        this.load();
      });
    });
    this.destroyRef.onDestroy(() => clearTimeout(this.copiedTimer));
  }

  load(): void {
    this.loading?.unsubscribe();
    this.loadFailed.set(false);
    this.error.set(null);
    if (!this.isAdmin() || !this.clientId()) return;
    this.isLoading.set(true);
    this.loading = this.linksService
      .list(this.clientId(), this.projectId())
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.isLoading.set(false)))
      .subscribe({
        next: (links) => this.links.set(links),
        error: () => this.loadFailed.set(true),
      });
  }

  shareUrl(link: IntakeLink): string {
    return absoluteAppUrl(link.shareUrl);
  }

  openCreate(): void {
    this.editing.set(null);
    this.formVisible.set(true);
  }

  openEdit(link: IntakeLink): void {
    this.editing.set(link);
    this.formVisible.set(true);
  }

  onSaved(link: IntakeLink): void {
    const known = this.links().some((item) => item.id === link.id);
    this.error.set(null);
    this.notice.set(known ? `${link.label} saved.` : `${link.label} created.`);
    if (known) this.replace(link);
    else this.links.update((links) => [link, ...links]);
  }

  copy(link: IntakeLink): void {
    void copyText(this.shareUrl(link)).then((copied) => {
      if (!copied) {
        this.error.set('The link was not copied. Select it and copy it yourself.');
        return;
      }
      this.error.set(null);
      this.copiedId.set(link.id);
      this.notice.set(`${link.label} link copied.`);
      clearTimeout(this.copiedTimer);
      this.copiedTimer = setTimeout(() => {
        this.copiedId.set(null);
        this.notice.set('');
      }, COPIED_MS);
    });
  }

  setEnabled(link: IntakeLink, isEnabled: boolean): void {
    this.replace({ ...link, isEnabled });
    this.run(link, this.linksService.update(link.clientId, link.id, { isEnabled }), {
      done: (saved) => {
        this.replace(saved);
        this.notice.set(`${link.label} ${isEnabled ? 'enabled' : 'disabled'}.`);
      },
      failed: 'The link was not changed. Try again.',
      undo: () => this.replace(link),
    });
  }

  confirmRotate(link: IntakeLink): void {
    this.confirmation.confirm({
      header: 'Rotate this link?',
      message: `"${link.label}" gets a new URL. The previous URL stops working immediately, so send the new one to the client.`,
      icon: 'pi pi-exclamation-triangle',
      acceptButtonProps: { label: 'Rotate link' },
      rejectButtonProps: { label: 'Cancel', severity: 'secondary', text: true },
      accept: () => this.rotate(link),
    });
  }

  confirmDelete(link: IntakeLink): void {
    this.confirmation.confirm({
      header: 'Delete this link?',
      message: `"${link.label}" stops working immediately. Tickets already sent through it stay. This can't be undone.`,
      icon: 'pi pi-exclamation-triangle',
      acceptButtonProps: { label: 'Delete', severity: 'danger' },
      rejectButtonProps: { label: 'Cancel', severity: 'secondary', text: true },
      accept: () => this.remove(link),
    });
  }

  private rotate(link: IntakeLink): void {
    this.run(link, this.linksService.rotate(link.clientId, link.id), {
      done: (saved) => {
        this.replace(saved);
        this.notice.set(`${link.label} has a new link.`);
      },
      failed: 'The link was not rotated. Try again.',
    });
  }

  private remove(link: IntakeLink): void {
    this.run(link, this.linksService.delete(link.clientId, link.id), {
      done: () => {
        this.links.update((links) => links.filter((item) => item.id !== link.id));
        this.notice.set(`${link.label} deleted.`);
      },
      failed: 'The link was not deleted. Try again.',
    });
  }

  private run<T>(
    link: IntakeLink,
    request: Observable<T>,
    { done, failed, undo }: { done: (result: T) => void; failed: string; undo?: () => void },
  ): void {
    this.busyId.set(link.id);
    this.error.set(null);
    request.pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.busyId.set(null))).subscribe({
      next: done,
      error: (error: unknown) => {
        undo?.();
        this.error.set(apiErrorMessage(error, failed));
      },
    });
  }

  private replace(link: IntakeLink): void {
    this.links.update((links) => links.map((item) => (item.id === link.id ? link : item)));
  }
}
